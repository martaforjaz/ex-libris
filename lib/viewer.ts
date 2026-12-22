import { libraryPage } from "./library"

export { baseBooks, baseCovers } from "./catalog"

// The request handler injects a filtered snapshot for readers.
export const viewer = libraryPage(false)
