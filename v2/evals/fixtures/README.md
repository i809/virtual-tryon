# Eval fixtures

Small, synthetic or licensed inputs used by CPU tests and the GPU smoke test.
No shopper images here: real cases live in the brand's private bucket under
`evals/golden/` and are never committed.

## Smoke fixture layout

```
pair-001/
├── person.jpg      full-body photo
├── garment.png     isolated flat garment
└── start.png       accepted try-on image (video smoke)
```

Binary images are not committed. Drop your own into `pair-001/` (or point
`--fixture` at another directory) before running:

```bash
cd v2/services/gpu
modal run smoke.py --fixture ../../evals/fixtures/pair-001 --mode image
modal run smoke.py --fixture ../../evals/fixtures/pair-001 --mode video
```

The directory name is arbitrary; `smoke.py` requires `person.jpg` + `garment.png`
for image mode and `start.png` for video mode.
