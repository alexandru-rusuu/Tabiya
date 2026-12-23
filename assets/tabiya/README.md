# Tabiya's portrait

An original character. The painting is AI-generated, on a home computer, with [Animagine XL 4.0](https://huggingface.co/cagliostrolab/animagine-xl-4.0) (CreativeML Open RAIL++-M, which claims no rights in the pictures made with it) and [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp).

There is one painting. For each expression only the eyes, brows and mouth were generated again, so the hair, the clothes and the light never change.

The rest was done with ordinary image code, not with a model. The background was a smooth gradient, so it could be worked out behind every hair and taken away. The top of the head and the end of the bow were cropped in the painting: they were stretched and rounded. The neck and the scarf behind the head were filled in, so that the head can move over them. The crown is put together from the fleur on the hairpin.

- `body.webp`: neck, scarf and coat, 1024 px
- `head.webp`: face and hair, 1024 px, same frame as the body
- `<mood>.webp`: only the part of the face that changes, laid over the head
- `<mood>-s.webp`: head and scarf together, 200 × 176 px, for small sizes
- `blink.webp`: closed eyes
- `crown.webp`: what you get for all 64 squares
- `portrait.webp`: the whole figure in one picture (smug), 768 px, for posters

`js/tabiya.js` says where each piece goes, and `js/life.js` moves them. `npm run icons` makes the app icons.
