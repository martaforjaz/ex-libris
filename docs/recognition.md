# How book recognition works

## Photograph the front

Use diffuse light, a contrasting background and one book at a time. Keep fingers away from the title and author names. If the spine or the background appears in the preview, move closer or retake the photo. Rotate the preview if the words are sideways.

The browser estimates a quadrilateral around the jacket and corrects perspective and uneven lighting. The preview preserves the photographed edition, including its wear. The app does not invent missing artwork or replace the book with a different edition.

## Check the text

The browser compares the image with small color grids for familiar covers. It runs Tesseract locally when it needs text. A second reading uses grayscale and higher contrast. For uncertain results and when time permits, a third reading adjusts the contrast around individual letters and uses automatic page segmentation.

The app compares the readings with known titles and names. It can recognize a byline with multiple authors, but ornate lettering, very small type, glare and quotes from reviewers can still lead to mistakes. Review the fields before saving.

## Identify an edition

Open **Find by ISBN or title**. Photograph the whole retail barcode on the back, including the clear margins to either side. The scanner first tries the browser barcode detector, then a local EAN-13 decoder. You can also type an ISBN-10 or ISBN-13. The app checks the final digit before looking it up.

The ISBN search accepts only records whose identifiers match the requested edition. A unique match can fill empty fields. Existing entries and competing results stay available for review. A title search can return several works or editions. Select a result to use its title and authors. The barcode image never replaces the cover.

## What leaves the device

Image processing and OCR run in the browser. Scanning an ISBN sends the decoded number through the app to Open Library and Google Books. Searching by title sends the title and any author you entered. Neither lookup sends the photograph. Catalog coverage varies and services can limit requests. Manual entry works without those services.

**Save book** sends the chosen cover and metadata to the library server. Check the preview first, especially if the app could not locate all four corners and kept the whole frame.
