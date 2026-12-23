import { normalize } from "@darkhorse/core";

/** "Allyn & Betty Taylor Library" -> "allyn-and-betty-taylor-library" */
export function slugify(value: string): string {
  return normalize(value).replace(/ /g, "-");
}
