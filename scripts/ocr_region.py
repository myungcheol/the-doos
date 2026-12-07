"""Compare native and enlarged PaddleOCR readings of a reviewer's selection."""
import argparse
import json

import cv2

from ocr_image import paddle_config


class InvalidSelection(ValueError):
    pass


def read_region(image_path, bounds):
    image = cv2.imread(image_path)
    if image is None:
        raise FileNotFoundError('cannot read scan')
    left, top, right, bottom = bounds
    height, width = image.shape[:2]
    if not (0 <= left < right <= width and 0 <= top < bottom <= height):
        raise InvalidSelection('selection outside scan')
    from paddleocr import PaddleOCR
    reader = PaddleOCR(**paddle_config())
    crop = image[top:bottom, left:right]
    readings = []
    for scale in (1, 2):
        pixels = crop if scale == 1 else cv2.resize(crop, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
        result, = reader.predict(pixels, text_rec_score_thresh=0.0)
        readings.append({'scale': scale, 'lines': [
            {'text': text, 'score': float(score)}
            for text, score in zip(result['rec_texts'], result['rec_scores'], strict=True) if text
        ]})
    return readings


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('image')
    parser.add_argument('bounds', nargs=4, type=int)
    args = parser.parse_args()
    try:
        readings = read_region(args.image, args.bounds)
    except FileNotFoundError as error:
        parser.exit(3, str(error))
    except InvalidSelection as error:
        parser.exit(2, str(error))
    print(json.dumps(readings, ensure_ascii=False))
