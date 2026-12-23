const WIDTH = 1200;
const HEIGHT = 675;
const MAX_BYTES = 512 * 1024;

/**
 * Turn any photo into the event cover the app expects: center-cropped to 16:9,
 * 1200 × 675, as a JPEG within the artwork upload limit.
 */
export async function prepareEventCover(file: File): Promise<File> {
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('That file could not be read. Choose a JPG, PNG or WebP photo.');
  });
  try {
    if (image.width < WIDTH / 2 || image.height < HEIGHT / 2) {
      throw new Error(`Choose a larger photo (at least ${WIDTH / 2} × ${Math.ceil(HEIGHT / 2)}).`);
    }
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot prepare photos.');
    const scale = Math.max(WIDTH / image.width, HEIGHT / image.height);
    const width = image.width * scale;
    const height = image.height * scale;
    // JPEG has no transparency.
    context.fillStyle = '#FFFFFF';
    context.fillRect(0, 0, WIDTH, HEIGHT);
    context.drawImage(image, (WIDTH - width) / 2, (HEIGHT - height) / 2, width, height);
    for (const quality of [0.88, 0.78, 0.66, 0.5]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob?.type === 'image/jpeg' && blob.size <= MAX_BYTES) {
        return new File([blob], 'event-cover.jpg', { type: 'image/jpeg' });
      }
    }
    throw new Error('This photo is too detailed to fit 512 KiB. Choose another one.');
  } finally {
    image.close();
  }
}
