#!/usr/bin/env node
// Human games for the rating estimate (docs/estimate.md): reads a Lichess database file (.pgn.zst, needs zstd)
// and writes, for each side of every analysed game, what each move cost.
//   node scripts/estimate-data.mjs lichess_db_standard_rated_2026-11.pgn.zst human.jsonl
import fs from 'node:fs';import {spawn} from 'node:child_process';import readline from 'node:readline';
const {moverWin,mateFor}=await import('../js/analysis.js');
const {phase}=await import('../js/chesslib.js');
const {bookLookup}=await import('../js/openings.js');
const {Chess}=await import('../vendor/chess.js');
const z=spawn('zstd',['-dc',process.argv[2]],{stdio:['ignore','pipe','ignore']});
const out=fs.createWriteStream(process.argv[3]);let h={},n=0,k=0,t0=Date.now();
for await(const line of readline.createInterface({input:z.stdout})){
 if(line[0]==='['){const m=line.match(/^\[(\w+) "(.*)"\]$/);if(m)h[m[1]]=m[2];continue}
 if(!line)continue;
 const g=h;h={};n++;
 if(!line.includes('[%eval'))continue;
 const [b,i]=(g.TimeControl||'').split('+').map(Number);
const est=b+40*(i||0);if(!(est>=180))continue;
 if(Math.abs(+g.WhiteRatingDiff)>30||Math.abs(+g.BlackRatingDiff)>30||/BOT/.test((g.WhiteTitle||'')+(g.BlackTitle||'')))continue;
 const mv=[...line.matchAll(/(?:\d+\.+ )([^\s{]+) \{([^}]*)\}/g)];
 const c=new Chess(),S=[],side={w:{loss:[],best:[],ph:''},b:{loss:[],best:[],ph:''}};let pre={cp:18};
 try{for(const [,san0,cm] of mv){const san=san0.replace(/[?!]+$/,'');
const col=c.turn(),ph=phase(c)[0];c.move(san);S.push(san);
  const e=cm.match(/%eval (#?)(-?[\d.]+)/);let post=e?(e[1]?{mate:+e[2]}:{cp:Math.round(+e[2]*100)}):c.isCheckmate()?{mate:col==='w'?1:-1}:c.isDraw()?{cp:0}:null;
  if(!post)break;
  if(!(S.length<=24&&bookLookup(S))){const wb=moverWin(col,pre);let l=Math.max(0,wb-moverWin(col,post));if(mateFor(col,pre)&&mateFor(col,post))l=Math.min(l,1);
const s=side[col];s.loss.push(+l.toFixed(1));s.best.push(Math.round(wb));s.ph+=ph}
  pre=post}}catch{continue}
 const ws=g.Result==='1-0'?1:g.Result==='0-1'?0:.5;
 for(const [col,e,s] of [['w',+g.WhiteElo,ws],['b',+g.BlackElo,1-ws]])out.write(JSON.stringify({elo:e,est,score:s,...side[col]})+'\n');k++;
}
out.end();console.log('games',n,'kept',k,(Date.now()-t0)/1000);
