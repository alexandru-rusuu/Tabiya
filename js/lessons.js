// The course: 64 lessons, one per square, a1 to h8. Text is Tabiya talking.
// Step types: take (collect every piece), move (find the move; `line` continues it), tap (squares),
// ask (question), play (finish it against Stockfish), line (an opening, move by move),
// theme (puzzles from js/puzzles.js), game (a full game with the coach).
// `any: true` on a move means "this is the move the lesson is about", not "the engine's only move".
// Every position is checked by scripts/check-lessons.mjs.
const E = '8/8/8/8/8/8/8/8 w - - 0 1';
const w = (p) => `${p} w - - 0 1`;
const b = (p) => `${p} b - - 0 1`;
const take = (p, max, ask) => ({ t: 'take', fen: w(p), max, ask });
const tap = (fen, sq, ask, why) => ({ t: 'tap', fen, sq: sq.split(' '), ask, why });
const move = (fen, ok, ask, why, x) => ({ t: 'move', fen, ok: ok === '#' ? '#' : ok.split(' '), ask, why, ...x });
const run = (fen, line, ask, why, x) => ({ t: 'move', fen, line: line.split(' '), ok: [line.split(' ')[0]], ask, why, ...x });
const ask = (fen, q, a, i, why) => ({ t: 'ask', fen, ask: q, a, i, why });
const play = (fen, goal, q, n) => ({ t: 'play', fen, goal, ask: q, n });
const theme = (k, n, q) => ({ t: 'theme', k, n, ask: q });
const line = (side, moves, notes) => ({ t: 'line', side, moves: moves.split(' '), notes });
const game = (r) => ({ t: 'game', rating: r });
const ANY = { any: true };

export const RANKS = [
  ['The pieces', 'Who is who, and how they walk'],
  ['The rules', 'Mate, stalemate and three odd moves'],
  ['Open your eyes', 'Stop giving pieces away'],
  ['Checkmates', 'How games actually end'],
  ['Tactics', 'Two threats, one move'],
  ['Openings', 'Ten good first moves'],
  ['Endings', 'When the kings come out'],
  ['Playing well', 'What to do when nothing is happening'],
];

const L = [
  // ---------------------------------------------------------------- 1
  ['The board', 'Every square has a name: the letter of its column, then the number of its row. White starts at the bottom, and the corner by your right hand is always light.', [
    tap(E, 'e4', 'Tap **e4**, the most famous square in chess.'), tap(E, 'b7', 'Now **b7**.'), tap(E, 'h1', 'And the light corner by White\'s right hand.', 'If that corner is dark, someone set the board up sideways. It happens in films all the time.')],
    'Letter first, then number.'],
  ['The rook', 'The rook goes in straight lines, as far as it likes. It cannot jump: a piece in the way stops it.', [
    take('8/8/8/p4p2/8/8/5p2/R7', 3, 'Take all three pawns in three moves.'), take('8/1p4p1/8/8/1P6/8/8/1R4p1', 3, 'Your own pawn blocks the short way. Three moves again.')],
    'Rooks love empty lines.'],
  ['The bishop', 'The bishop slides on diagonals. Look closely and you will notice it never leaves its colour, not once in the whole game. That is why you get two.', [
    take('3p4/8/8/p5p1/8/8/8/2B5', 3, 'Three pawns, three moves.'), take('2p5/8/p7/8/6p1/8/8/5B2', 3, 'The other bishop, the other colour.')],
    'One bishop sees half the board. Two see all of it.'],
  ['The queen', 'Rook and bishop in one body. She is the strongest piece, which is also why everybody chases her.', [
    take('7p/3p4/8/8/8/7p/8/3Q4', 3, 'Take everything in three moves.'), take('p6p/8/8/8/8/8/8/Q6p', 3, 'All the corners.')],
    'Strong, and expensive to lose.'],
  ['The king', 'One step in any direction, but never onto a square where he could be taken. Lose him and you lose the game.', [
    take('8/8/8/8/4p3/4p3/4p3/4K3', 3, 'Walk up the file and take the pawns.'), tap(w('3r4/8/8/8/8/8/8/4K3'), 'e2 f1 f2', 'The rook guards the whole d-file. Tap the three squares where the king is safe.', 'He cannot step on d1 or d2.')],
    'He never steps into danger.'],
  ['The knight', 'Two steps straight, one to the side. He is the only one who jumps over other pieces, and he always lands on the opposite colour.', [
    take('8/8/5p2/3p4/8/2p5/8/1N6', 3, 'Three jumps, three pawns.'), take('3p4/8/2p5/4p3/8/5p2/8/6N1', 4, 'Four in a row.')],
    'Light, dark, light, dark.'],
  ['The pawn', 'My people. We walk forward one step (two the first time) and we take diagonally. We never go back.', [
    take('8/8/8/1p6/2p5/3p4/4P3/8', 3, 'Take three times in a row.'), tap(w('8/8/8/3ppp2/4P3/8/8/8'), 'd5 f5', 'Where can this pawn go? Tap both squares.', 'Not e5: a pawn cannot take what stands right in front of it.')],
    'Walk straight, take sideways, no regrets.'],
  ['Check', 'When the king is attacked, that is check, and you have to deal with it now. Three ways: take the attacker, block the line, or move away.', [
    move(w('4r1k1/5ppp/8/1B6/8/8/3P1PPP/4K3'), 'Bxe8', 'Your king is in check. The best answer is to **take** the attacker.'),
    move(w('6k1/5ppp/8/8/1b6/8/1PP2PPP/4K3'), 'c3', 'This time **block** with a pawn, so the bishop has to run.', 'Blocking with a pawn costs nothing and gains a move.', ANY),
    tap(w('4r1k1/8/8/8/8/8/5P2/4K3'), 'd1 d2 f1', 'Nothing to take, nothing to block with. Tap the squares he can **run** to.')],
    'Take, block, run. In that order.'],
  // ---------------------------------------------------------------- 2
  ['Checkmate', 'Check with no way out: no capture, no block, nowhere to run. The game is over, and nobody ever really takes the king.', [
    move(w('6k1/5ppp/8/8/8/8/8/R3K3'), '#', 'Checkmate in one. His own pawns shut him in.'), move(w('7k/8/6K1/8/8/8/Q7/8'), '#', 'The king helps. Mate in one.'), theme('mate1', 3, 'Mate in one.')],
    'No capture, no block, no escape.'],
  ['Stalemate', 'If a player is **not** in check but has no legal move, it is a draw. More won games are ruined by this than by anything else at the start.', [
    ask(b('7k/5Q2/8/8/8/8/8/K7'), 'Black to move. What is this?', ['Checkmate, White wins', 'Stalemate, a draw', 'Just check'], 1, 'The king is not attacked, but every square around him is. Draw, with a whole queen extra.'),
    move(w('7k/5K2/8/8/8/8/8/1Q6'), '#', 'There is a mate here and there is a stalemate. Find the mate.', 'Qg6 would have been stalemate.')],
    'When you are winning, leave him one square until you mate.'],
  ['Castling', 'The king moves two squares and the rook jumps over him. Only if neither has moved, nothing stands between them, and the king does not start in, cross or land on an attacked square.', [
    move('r1bqk1nr/pppp1ppp/2n5/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4', 'O-O', 'Castle on the short side: move the king two squares to the right.', 'King safe, rook awake, one move.', ANY),
    move('r3k2r/ppp2ppp/8/8/8/8/PPP2PPP/R3K2R w KQkq - 0 1', 'O-O-O', 'Now on the long side.', 'The rook lands on an open file.', ANY),
    ask('4k3/8/8/8/8/5r2/6PP/4K2R w K - 0 1', 'Can White castle here?', ['Yes', 'No, he would cross an attacked square'], 1, 'The rook watches f1. He may not pass through check.')],
    'Castle early. You will rarely be sorry.'],
  ['En passant', 'The strange one. If an enemy pawn uses its double step to slip past yours, you may take it as if it had moved only one. Only right away, on the very next move.', [
    move('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'exd6', 'Black just played d7 to d5. Take it in passing.', 'Your pawn lands on d6 and theirs disappears from d5.', ANY),
    ask(w('4k3/8/8/3pP3/8/8/8/4K3'), 'You waited a move. Can you still take it?', ['Yes', 'No, the chance is gone'], 1, 'It is now or never.')],
    'Now or never.'],
  ['Promotion', 'A pawn that reaches the far side becomes a queen, rook, bishop or knight. This is the whole reason I get up in the morning.', [
    move(w('8/P5k1/8/8/8/8/8/K7'), 'a8=Q', 'Make a queen.', '', ANY), run(w('8/3q1P1k/8/8/8/8/PP6/K7'), 'f8=N+ Kg8 Nxd7', 'Make a queen and Black mates you on d1. What else can a pawn become?', 'Check to the king and an attack on the queen, in one move.')],
    'Almost always a queen. Almost.'],
  ['What things are worth', 'Pawn 1, knight 3, bishop 3, rook 5, queen 9. The king has no price. These are not rules, just a good way to know if a trade smells.', [
    move(w('6k1/5ppp/8/2n1q3/3P4/8/5PPP/6K1'), 'dxe5', 'Your pawn can take the knight or the queen.'),
    ask(E, 'You give a rook and get a bishop and a knight. Good deal?', ['Yes, 6 for 5', 'No, the rook is bigger'], 0, 'Two pieces usually beat a rook.'),
    theme('free', 2, 'Something is free. Take it.')],
    '1, 3, 3, 5, 9.'],
  ['Draws', 'Not every game has a winner. Stalemate you know. You can also agree to it, repeat the same position three times, or go fifty moves without a capture or a pawn move.', [
    ask(w('8/8/4k3/8/8/3KB3/8/8'), 'King and bishop against king. Can White win?', ['Yes, slowly', 'No, it is a draw'], 1, 'A lone bishop can never give mate. Same for a lone knight.'),
    ask(w('6k1/6p1/8/7Q/8/8/rr6/6K1'), 'You are losing badly, but you can give check forever. What happens?', ['You lose anyway', 'The position repeats and it is a draw'], 1, 'It is called perpetual check, and it has saved many bad afternoons.')],
    'A draw from a lost position feels like a win.'],
  ['Your first game', 'You know every rule now. I will play very gently and tell you what I think of each move. Losing is fine. I have lost a great many games, usually to a rook.', [game(400)],
    'Nobody learns chess by reading about it.'],
  // ---------------------------------------------------------------- 3
  ['Free pieces', 'Before you think of anything clever, look for something nobody is guarding. Beginners\' games are decided by this, and quite a few of the others.', [theme('free', 4, 'One piece is not protected.')],
    'Loose pieces get taken.'],
  ['Counting', 'A piece is attacked twice and guarded once? Then you can win it. Count attackers, count defenders, and check who has to take first.', [
    ask(w('4k2r/2p2ppp/3p4/8/8/3R4/3R1PPP/4K3'), 'Two rooks attack d6, one pawn guards it. Take?', ['Yes, two against one', 'No, a rook costs more than two pawns'], 1, 'You would win two pawns and lose a rook. Count, but look at prices too.'),
    run(w('3r2k1/5ppp/3n4/8/8/3R4/3R2PP/6K1'), 'Rxd6 Rxd6 Rxd6', 'Two attackers, one defender, and this time the price is right.', '', ANY)],
    'Count first, then look at the price.'],
  ['Protecting', 'When something is attacked you can move it, guard it, block the line, or hit back harder. Guard with the cheapest piece you have, which is usually one of us.', [
    move(w('4r1k1/pp5p/8/4N3/8/8/PP1P1PPP/6K1'), 'f4 d4', 'Protect the knight with a pawn.', 'Now it stands there like a rock.', ANY),
    ask(w('4r1k1/pp5p/8/4N3/5P2/8/PP1P2PP/6K1'), 'Would Black take it now?', ['Yes', 'No, a rook for a knight loses out'], 1, 'Five for three. Let them.')],
    'Pawns are the best bodyguards.'],
  ['What do they want?', 'After every move your opponent makes, ask one question: what are they threatening? Do this and you will already beat most people you know.', [
    ask('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'You are Black. What does White threaten?', ['Qxf7, checkmate', 'Bb5, a pin', 'Nothing much'], 0, 'Queen and bishop both look at f7.'),
    move('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'g6 Qe7 Qf6 Nh6', 'Stop it.', 'g6 is the nicest: it also chases the queen.', ANY)],
    'Ask it every single move.'],
  ['Checks, captures, threats', 'Not sure what to do? Look at every check. Then every capture. Then every threat. In that order, because those are the moves your opponent has to answer.', [theme('mix', 5, 'Checks first, then captures, then threats.')],
    'Loud moves first.'],
  ['Mate in one', 'Six positions, six mates. Take your time: look where the king can go, then close the door.', [theme('mate1', 6, 'Mate in one.')],
    'Find his escape squares, then take them away.'],
  ['The blunder check', 'You found a nice move. Before you touch it: if I play this, what can they take? One second, every move. It is worth hundreds of rating points.', [
    ask(w('r1bqkbnr/ppp2ppp/2np4/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R'), 'The pawn on e5 looks tasty. Knight takes?', ['Yes, free pawn', 'No, it is guarded'], 1, 'The d6 pawn takes back, and you gave three for one.'),
    ask(w('3r2k1/5ppp/8/8/8/8/3Q1PPP/6K1'), 'Your queen can take the rook on d8. Safe?', ['Yes', 'No'], 0, 'Nothing guards it. When you have checked, trust yourself and take.'), theme('free', 2, 'Check it, then take it.')],
    'One second. Every move.'],
  ['Second game', 'A bit stronger now. Your only job is to not give pieces away. Everything else is a bonus.', [game(600)],
    'A quiet game with no gifts is a good game.'],
  // ---------------------------------------------------------------- 4
  ['Two rooks', 'The lawnmower. One rook holds a row, the other checks on the next, and they push him to the edge.', [play(w('8/8/8/4k3/8/8/8/RR4K1'), 'mate', 'Mate him with the two rooks.')],
    'One holds, one checks, swap.'],
  ['King and queen', 'Make his box smaller with the queen, then bring your own king. She cannot do it alone. Watch out for stalemate at the edge.', [play(w('8/8/8/4k3/8/8/8/3QK3'), 'mate', 'Mate with king and queen.')],
    'Shrink the box, walk the king over, mate.'],
  ['King and rook', 'The same idea, slower. The rook cuts him off, your king stands face to face with him, then a check pushes him back one row.', [play(w('8/8/8/4k3/8/8/8/4K2R'), 'mate', 'Mate with king and rook. Patience.')],
    'Kings face to face, then check.'],
  ['The back row', 'He castled, he is safe behind his pawns, and he can never get out. A rook or queen on the last row finishes it.', [move(w('6k1/5ppp/8/8/8/8/5PPP/3R2K1'), '#', 'His own pawns are the wall.'), theme('backrank', 4, 'Find the way to the back row.')],
    'Give your own king a window: h3 costs one move.'],
  ['Smothered', 'The prettiest one. The king is so well surrounded by his own people that a single knight is enough.', [
    move(w('6rk/6pp/8/6N1/8/8/8/K7'), '#', 'One jump.'), run(w('r5k1/5Npp/8/8/2Q5/8/8/6K1'), 'Nh6+ Kh8 Qg8+ Rxg8 Nf7#', 'Three moves, and you will have to give up the queen. First, double check.', 'People have been showing this one off for five hundred years.', ANY)],
    'Knights do not care about walls.'],
  ['The four-move mate', 'Everyone meets it once. Learn to do it, and mostly learn to stop it, because good players just thank you for the tempo.', [
    move('r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', '#', 'They did not see it coming.'),
    move('r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'g6', 'Now you are Black. Block and hit the queen with one pawn.', 'She has wasted a move, and you have not.', ANY)],
    'f7 is the weak spot. Yours is f2.'],
  ['Queen at the door', 'Put the queen right next to the king, with somebody guarding her. He cannot take her and he cannot pass her.', [theme('queenmate', 5, 'Guarded queen, right in his face.')],
    'She needs one friend.'],
  ['Mate in two', 'First move: take away a square or force him somewhere. Second move: mate. Look at checks first, but the quiet move is sometimes the killer.', [theme('mate2', 5, 'Mate in two.')],
    'Force him, then finish.'],
  // ---------------------------------------------------------------- 5
  ['The knight fork', 'One knight, two targets. Only one of them can be saved. Look for two pieces standing a jump away from the same square.', [
    run(w('r3k3/8/8/3N4/8/8/PP6/4K3'), 'Nc7+ Kd7 Nxa8', 'King and rook. Hit both.'), theme('nfork', 4, 'Where does the knight hit two things?')],
    'Two targets, one hop.'],
  ['Everybody forks', 'Queens, rooks, bishops, even kings can fork. When a pawn does it, it is rude, and I am proud.', [
    move(w('6k1/pp3ppp/2n1b3/8/3PP3/8/PP3PPP/4R1K1'), 'd5', 'Make me proud.'), theme('fork', 4, 'Attack two things at once.')],
    'Any piece can do it.'],
  ['The pin', 'A piece that cannot move, because something more valuable stands behind it. It is stuck there. So attack it again.', [
    move(w('4k3/5ppp/8/4q3/8/8/PP3PPP/R4K2'), 'Re1', 'The queen stands in front of her king.'), theme('pin', 4, 'Use a pin, or make one.')],
    'Pinned pieces do not defend.'],
  ['The skewer', 'A pin turned around: the big one is in front. He steps aside and you take what was hiding behind.', [
    run(w('8/8/8/3k3q/8/8/8/R5K1'), 'Ra5+ Kd4 Rxh5', 'Check, and see what is behind him.'), theme('skewer', 3, 'Big piece in front, small one behind.')],
    'Kings on open lines are asking for it.'],
  ['Discovered attack', 'You move one piece and the one behind it attacks. Two moves for the price of one, and the front piece can do whatever it wants.', [
    move(w('4k3/8/8/1q6/4N3/8/8/4R1K1'), 'Nd6+ Nc3+', 'The rook is waiting behind the knight. Go somewhere useful.'), theme('discovered', 4, 'Step aside with a purpose.')],
    'What is behind your pieces?'],
  ['Double check', 'Two pieces give check at once. Nobody can take both or block both, so the king has to run. The strongest move in chess.', [
    run('rnb1kb1r/pp3ppp/2p5/4q3/4n3/3Q4/PPPB1PPP/2KR1BNR w kq - 0 1', 'Qd8+ Kxd8 Bg5+ Kc7 Bd8#', 'Richard Réti played this in Vienna in 1910. Start by giving away the queen.', 'Two pieces, two checks, no answer.')],
    'Against a double check only the king can move.'],
  ['Remove the guard', 'If a piece is only safe because of its bodyguard, deal with the bodyguard.', [
    move(w('6k1/1p3ppp/p1n5/1B6/3b4/8/3R1PPP/6K1'), 'Bxc6', 'The bishop on d4 has one protector.', 'Now the bishop hangs.', ANY), theme('removeDefender', 4, 'Who is guarding it? Take that one.')],
    'Ask what the defender is doing.'],
  ['Trapped', 'Some pieces walk in and cannot walk out. You do not have to take them right away. Close the door first.', [
    move(w('4k3/5ppp/8/8/8/8/bPP2PPP/2K5'), 'b3', 'The bishop took a pawn on a2. It should not have.', 'Even Bobby Fischer lost a bishop like this, in a world championship.'), theme('trap', 3, 'It has no safe square left.')],
    'Before you go in, know how you get out.'],
  // ---------------------------------------------------------------- 6
  ['The centre', 'Pieces in the middle go everywhere, pieces at the edge go nowhere. So start with a centre pawn. e4 or d4, both are good, stop worrying.', [
    line('w', 'e4 e5 Nf3', ['Take space and free the bishop and queen.', '', 'Attack the pawn and get a piece out. Two jobs.']), line('w', 'd4 d5 c4', ['The other way to start.', '', 'Nudge the centre from the side.'])],
    'One pawn in the middle, then the pieces.'],
  ['Get everybody out', 'Knights and bishops first, each one once. If you move the same piece three times, the others are still asleep.', [
    line('w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6 d3', ['Centre.', '', 'Knight.', '', 'Bishop.', '', 'King to safety, already.', '', 'Guard e4 and open the way for the other bishop.'])],
    'New piece every move.'],
  ['Tuck him in', 'A king in the middle gets mated in the middle. Castle in the first ten moves and then leave the pawns in front of him alone.', [
    line('w', 'd4 d5 Nf3 Nf6 e3 e6 Bd3 Be7 O-O', ['Centre.', '', 'Knight.', '', 'Let the bishop out.', '', 'It looks at h7. Remember that.', '', 'Done. Now you can think about attacking.'])],
    'Castle, then leave those pawns alone.'],
  ['Leave the queen home', 'If she comes out early, everybody attacks her and gets a free move doing it. Watch.', [
    line('w', 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4', ['', '', 'Take.', '', 'A new piece out **and** the queen has to run. That is a free move.', '', 'You own the centre and she has moved twice.'])],
    'Let your opponent bring her out first.'],
  ['The Italian', 'My favourite for learning. Simple moves, active pieces, and it has been good for about four hundred years.', [
    line('w', 'e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d3 d6 O-O', ['', '', '', '', 'Look at f7.', '', 'Preparing d4 for later.', '', 'Solid.', '', 'Everybody is safe. Now the game starts.'])],
    'Bishop on c4, eyes on f7.'],
  ['The Queen\'s Gambit', 'Not really a gambit: if Black takes the pawn, you get it back and own the centre as well.', [
    line('w', 'd4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3', ['', '', 'Offer the pawn.', '', 'More pressure on d5.', '', 'Pin the knight.', '', 'Now the other bishop can move.', '', 'All natural moves.'])],
    'Pressure on d5, all game long.'],
  ['The Sicilian', 'As Black you do not have to copy White. Trade a side pawn for a centre pawn and play for a win.', [
    line('b', 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6', ['', 'Fight for d4 from the side.', '', 'Guard e5.', '', 'A side pawn for a centre pawn. Good trade.', '', 'Hit e4.', '', 'The Najdorf. A small move that keeps everything off b5.'])],
    'Unbalanced, and that is the point.'],
  ['The London, and a game', 'If you want one opening against everything, this is it: the same friendly setup every time. Learn it, then use it on me.', [
    line('w', 'd4 d5 Bf4 Nf6 e3 e6 Nf3 Bd6 Bg3 O-O Bd3', ['', '', 'Bishop out before the door closes.', '', '', '', '', '', 'Keep the bishop.', '', 'Same squares every game.']), game(800)],
    'One setup, thousands of games.'],
  // ---------------------------------------------------------------- 7
  ['The race', 'A pawn runs, a king chases. Draw a square from the pawn to the far side: if the king can step into it, he catches the pawn.', [
    ask(w('8/8/8/P6k/8/8/8/K7'), 'White to move. Does the king catch it?', ['Yes', 'No, it is too far'], 1, 'The square is a5, d5, d8, a8. He is miles away.'), play(w('8/8/8/P6k/8/8/8/K7'), 'promote', 'Then run.')],
    'Draw the square. No counting needed.'],
  ['The opposition', 'Two kings face to face with one square between them. Whoever has to move must give way. In king endings, that decides everything.', [
    move(w('8/8/8/4k3/8/3K4/4P3/8'), 'Ke3', 'Take the opposition.', 'Now he has to step aside and you go forward.'), play(w('8/8/8/4k3/8/3K4/4P3/8'), 'promote', 'Now win it. King in front of the pawn, pawn behind.')],
    'Make him move first.'],
  ['King in front', 'The king leads and the pawn follows. If the pawn runs ahead alone, it usually ends in a draw and embarrassment.', [play(w('8/4k3/8/4K3/8/4P3/8/8'), 'promote', 'You have exactly one spare pawn move. Use it well and he has to step aside.')],
    'King first, pawn second.'],
  ['Holding the draw', 'A pawn down and still alive. Stay in front of the pawn, and when you must step back, step **straight** back.', [play(b('8/4k3/8/4P3/4K3/8/8/8'), 'hold', 'You are Black. Hold on for ten moves.', 10)],
    'Straight back, never sideways.'],
  ['Building a bridge', 'Rook endings happen more than any other. This is the one win you must know: your king is stuck in front of the pawn, and the rook builds him a shelter.', [
    run(w('1K6/1P1k4/8/8/8/8/r7/2R5'), 'Rd1+ Ke7 Rd4', 'First push the other king away. Then put the rook on the fourth row.', 'When the checks come, the rook will block. That is the bridge.', ANY), play(w('1K6/1P2k3/8/8/3R4/8/r7/8'), 'promote', 'Finish it.')],
    'Rook to the fourth row.'],
  ['The third row', 'And this is the draw you must know. Your rook guards the third row in front of you so the enemy king cannot come forward. When the pawn steps there, go behind and check him forever.', [
    ask(b('4k3/7R/1r6/3KP3/8/8/8/8'), 'White\'s pawn has not moved to e6 yet. What does your rook do?', ['Stay on the sixth row', 'Give checks now', 'Trade rooks'], 0, 'While the rook is there, the white king has no way in.'), play(b('4k3/7R/1r6/3KP3/8/8/8/8'), 'hold', 'Hold for twelve moves.', 12)],
    'Wait on the row, then check from behind.'],
  ['Rook behind the pawn', 'A rook belongs behind a passed pawn, yours or theirs. With every step the pawn takes, your rook gets more room and the other rook gets less.', [
    move(w('r7/5kpp/8/P7/8/8/5PPP/1R4K1'), 'Ra1', 'Put the rook where it belongs.', 'Black\'s rook is now a babysitter.', ANY)],
    'Behind. Always behind.'],
  ['Breakthrough', 'Three pawns against three, no kings nearby. It looks blocked. It is not, if two of us are willing to go first.', [
    run(w('7k/ppp5/8/PPP5/8/8/8/7K'), 'b6 axb6 c6 bxc6 a6', 'Start in the middle.', 'Nothing can stop the last one. We remember the other two.', ANY)],
    'Sometimes a pawn is worth more gone.'],
  // ---------------------------------------------------------------- 8
  ['A good square', 'A knight on a square that no pawn can ever attack is worth almost a rook. Look for holes in the enemy camp.', [
    tap(w('2r2rk1/pp3ppp/3p4/4p3/4P3/2N5/PP3PPP/2R2RK1'), 'd5', 'Black has no c-pawn, and the e-pawn has gone past. Tap the hole.'), move(w('2r2rk1/pp3ppp/3p4/4p3/4P3/2N5/PP3PPP/2R2RK1'), 'Nd5', 'Move in.', 'Nobody can throw him out.', ANY)],
    'Find the hole, move in.'],
  ['Open files', 'A file with no pawns is a road into the enemy position. Get a rook there first, then a second one behind it.', [
    ask(w('r4rk1/pp3ppp/8/3p4/8/8/PP3PPP/R4RK1'), 'Which files have no pawns at all?', ['c and e', 'd', 'a and h'], 0, 'The d-file is only half open: Black\'s pawn is still there.'), move(w('r4rk1/pp3ppp/8/3p4/8/8/PP3PPP/R4RK1'), 'Rac1 Rfc1 Rae1 Rfe1 Rfd1 Rad1', 'Put a rook to work.', 'A rook on a closed file is just furniture.', ANY)],
    'Rooks need roads.'],
  ['The bad bishop', 'When your pawns stand on the colour of your bishop, he is just a tall pawn. Put the pawns on the other colour, or trade him.', [
    ask(w('6k1/pp3ppp/4p3/3pP3/3P1P2/2P5/1B1N2PP/6K1'), 'Which of White\'s pieces would you happily trade?', ['The knight on d2', 'The bishop on b2'], 1, 'Locked behind c3, d4 and e5, all dark like him.')],
    'Pawns on one colour, bishop on the other.'],
  ['Our side of the story', 'Pawns cannot go back, so every pawn move is a decision you live with. Doubled and lonely pawns need looking after, and the pieces doing that are not attacking.', [
    tap(w('6k1/p4ppp/2p5/2p5/8/4P3/PP3PPP/6K1'), 'c5 c6', 'Tap Black\'s doubled pawns.', 'They cannot protect each other.'), ask(w('6k1/pp3ppp/5n2/3p4/8/2N5/PP3PPP/6K1'), 'The d5 pawn has no pawns beside it. Where should White\'s blocker stand?', ['Right in front, on d4', 'Behind it', 'It does not matter'], 0, 'In front of a lonely pawn is the safest square on the board.')],
    'Think twice before you push one of us.'],
  ['Giving things away on purpose', 'Sometimes you give a piece because what you get is worth more: the enemy king. Do not do it for style. Do it because you counted.', [theme('sac', 4, 'Give something, get more.')],
    'If you can count it, it is not a gamble.'],
  ['Going for the king', 'Count the attackers near the enemy king and the defenders. If you have more, open lines. If you do not, bring more first.', [theme('mate2', 4, 'He is in trouble. Two moves.'), theme('mate3', 2, 'Three moves. Slowly.')],
    'Bring one more piece than you think you need.'],
  ['Winning a won game', 'The hardest thing in chess. When you are ahead, trade pieces, keep it simple, and do not stop asking what they want.', [play(w('6k1/5pp1/7p/8/8/8/5PPP/3RR1K1'), 'mate', 'Black has only pawns. Do not relax. Mate him.')],
    'Ahead? Trade pieces, not pawns.'],
  ['The last square', 'You started on a1 not knowing how a rook moves. One more game, and I will not be gentle. Win, lose or draw, you know what happens to a pawn who gets this far.', [game(1200)],
    'See you on the other side.'],
];

export const LESSONS = L.map(([title, intro, steps, keep], i) => ({ i, sq: 'abcdefgh'[i % 8] + (Math.floor(i / 8) + 1), rank: Math.floor(i / 8), title, intro, steps, keep }));
export const lessonAt = (sq) => LESSONS.find((l) => l.sq === sq);
