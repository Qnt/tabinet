/** A site's icon at 48 by 48. `pale`: it is nearly white and needs a dark ground. */
export async function drawIcon(address: string) {
  const im = new Image();
  im.src = address;
  await im.decode();
  const canvas = document.createElement('canvas'),
    x = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  canvas.width = canvas.height = 48;
  x.imageSmoothingQuality = 'high';
  x.drawImage(im, 0, 0, 48, 48);
  const { data } = x.getImageData(0, 0, 48, 48);
  let light = 0,
    seen = 0;
  for (let i = 0; i < data.length; i += 4) {
    seen += data[i + 3];
    light += ((data[i] * 0.3 + data[i + 1] * 0.6 + data[i + 2] * 0.1) / 255) * data[i + 3];
  }
  return { canvas, pale: seen > 0 && light / seen > 0.88 };
}
