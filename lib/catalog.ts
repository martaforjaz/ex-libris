// Set to false before the first launch to start with empty shelves.
export const includeDemo: boolean = true

// A slash marks a title line break on the cover. The palette also colors the spine.
// Each entry contains author, title lines, paper, ink, accent, width, height and ornament.
type Edition = [string, string, string, string, string, number, number, string]
const editions: Edition[] = [
  ['Louisa May Alcott', 'Little/Women', '963e43', 'fff4d9', 'efb385', 44, 224, '✳'],
  ['Jane Austen', 'Emma', 'd2e3d8', '164534', 'b3523e', 38, 208, '✦'],
  ['Jane Austen', 'Persuasion', 'f3dfb9', '542943', 'aa5f51', 33, 190, '❖'],
  ['Jane Austen', 'Pride and/Prejudice', '284957', 'fff0d4', 'dfa05e', 42, 219, '✦'],
  ['Jane Austen', 'Sense and/Sensibility', 'ab5738', 'fff5dd', 'efd2a0', 39, 203, '✳'],
  ['Anne Brontë', 'Agnes Grey', 'ebe7d6', '203e47', 'b25b43', 34, 182, '❖'],
  ['Charlotte Brontë', 'Jane Eyre', '273339', 'f5dfba', 'd88668', 46, 230, '✧'],
  ['Charlotte Brontë', 'Villette', '576389', 'fbf2e0', 'ddba83', 42, 220, '✴'],
  ['Emily Brontë', 'Wuthering/Heights', '38564a', 'fff2cf', 'c5ae72', 38, 200, '❋'],
  ['Frances Hodgson Burnett', 'The Secret/Garden', 'e6ca73', '24433c', 'a44d36', 36, 194, '✳'],
  ['Lewis Carroll', 'Alice’s/Adventures/in Wonderland', '21536a', 'faf0dc', 'f19280', 38, 213, '♦'],
  ['Lewis Carroll', 'Through the/Looking-Glass', 'b6393f', 'fff1d7', 'ffc29f', 35, 205, '♦'],
  ['Charles Dickens', 'A Christmas/Carol', '143d32', 'f3e6c6', 'd29755', 32, 182, '✴'],
  ['Charles Dickens', 'Great/Expectations', 'b7ccd0', '203342', 'aa5134', 48, 225, '✷'],
  ['Charles Dickens', 'Oliver Twist', '7b412b', 'f9e1bd', 'dfae81', 43, 217, '❖'],
  ['Arthur Conan Doyle', 'A Study/in Scarlet', '96273a', 'f5e7d2', 'fcb295', 35, 198, '◉'],
  ['Arthur Conan Doyle', 'The Hound/of the/Baskervilles', '242f36', 'efe5cb', 'bd8e48', 39, 212, '◉'],
  ['George Eliot', 'Middlemarch', 'f1debf', '55293b', 'b25236', 50, 229, '✧'],
  ['Thomas Hardy', 'Far from the/Madding Crowd', '486448', 'fff5df', 'e9bc7d', 41, 217, '✳'],
  ['Herman Melville', 'Moby-Dick', '1d344c', 'fff3d9', '71b6ba', 48, 230, '✷'],
  ['Mary Shelley', 'Frankenstein', 'ccceab', '192f2d', '875132', 38, 203, '✴'],
  ['Bram Stoker', 'Dracula', '301d30', 'ffe7c6', 'df6559', 45, 220, '◆'],
  ['H. G. Wells', 'The Time/Machine', 'e29d5d', '172e3f', '733f39', 34, 187, '◉'],
  ['Oscar Wilde', 'The Picture/of Dorian Gray', '144744', 'ffedd8', 'deab67', 37, 206, '✧'],
]

const selection = includeDemo ? editions : []
export const baseBooks: string[][] = selection.map(([author, title]) => [author, title.replaceAll('/', ' ')])
export const baseCovers = selection.map(([, title, paper, ink, accent, width, height, mark], i) => ({
  ref: String(i + 1),
  pic: `/covers/${i + 1}.svg`,
  sp: [paper, ink, accent, String(width), String(height), mark],
  lines: title.split('/'),
}))

// Additional titles help identify a book without adding it to the shelf.
export const references: Record<string, string[]> = includeDemo ? {
  'Louisa May Alcott': ['Little Men', 'Jo’s Boys'],
  'Jane Austen': ['Mansfield Park', 'Northanger Abbey'],
  'Anne Brontë': ['The Tenant of Wildfell Hall'],
  'Charlotte Brontë': ['Shirley', 'The Professor'],
  'Frances Hodgson Burnett': ['A Little Princess'],
  'Charles Dickens': ['David Copperfield', 'A Tale of Two Cities', 'Bleak House'],
  'Arthur Conan Doyle': ['The Sign of Four', 'The Valley of Fear'],
  'George Eliot': ['Silas Marner', 'The Mill on the Floss'],
  'Thomas Hardy': ['Jude the Obscure', 'The Return of the Native'],
  'Herman Melville': ['Typee', 'Omoo'],
  'Mary Shelley': ['The Last Man'],
  'Bram Stoker': ['The Jewel of Seven Stars'],
  'H. G. Wells': ['The Invisible Man', 'The War of the Worlds'],
  'Oscar Wilde': ['The Happy Prince and Other Tales'],
} : {}
