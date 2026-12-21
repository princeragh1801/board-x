import PptxGenJS from 'pptxgenjs';

// 2×2 PNG
export const SAMPLE_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mP8z8Dwn4GBgYGJAQoAHxcCAr7ilc8AAAAASUVORK5CYII=';

/** A small lesson deck like teachers use: title slide, bullets, a text box with a picture, colour. */
export async function makeSampleDeck(): Promise<Uint8Array> {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';

  const s1 = pptx.addSlide();
  s1.addText('Photosynthesis', {
    x: 0.5,
    y: 1.5,
    w: 9,
    h: 1.2,
    fontSize: 44,
    bold: true,
    align: 'center',
  });
  s1.addText('Class 7 Science', { x: 0.5, y: 2.9, w: 9, h: 0.8, fontSize: 24, align: 'center' });

  const s2 = pptx.addSlide();
  s2.addText('What plants need', { x: 0.5, y: 0.3, w: 9, h: 0.9, fontSize: 32, bold: true });
  s2.addText(
    [
      { text: 'Sunlight', options: { bullet: true } },
      { text: 'Water from the roots', options: { bullet: true } },
      { text: 'Carbon dioxide from the air', options: { bullet: true } },
    ],
    { x: 0.5, y: 1.4, w: 9, h: 3, fontSize: 20 },
  );

  const s3 = pptx.addSlide();
  s3.addText('Leaf diagram', { x: 0.5, y: 0.4, w: 4, h: 0.8, fontSize: 28, color: 'C92A2A' });
  s3.addImage({ data: `image/png;base64,${SAMPLE_PNG}`, x: 5, y: 1, w: 4, h: 3 });

  const s4 = pptx.addSlide();
  s4.background = { color: 'FFF3BF' };
  s4.addText('Exit ticket: name one input of photosynthesis', {
    x: 1,
    y: 2,
    w: 8,
    h: 1,
    fontSize: 24,
  });

  const out = (await pptx.write({ outputType: 'uint8array' })) as Uint8Array;
  return out;
}
