export const STORY_CATEGORIES = [
  "Politika",
  "Ekonomika",
  "IT & Věda",
  "Svět & Společnost",
  "Praha 6 & Praha",
  "Ostatní",
] as const;

export type StoryCategory = (typeof STORY_CATEGORIES)[number];
