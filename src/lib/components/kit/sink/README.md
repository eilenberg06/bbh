# Kitchen sink sections

Every `.svelte` file in this folder is one section of the kit's Components page (`/kit/components`)
and is found by itself. A section file:

- declares itself in a module script:
  `<script lang="ts" module>export const section = { id: 'forms', title: 'Forms', order: 20 };</script>`
  (`order` sorts the page; use the number your work package was given);
- takes the props `{ name: string; copy: Copy }` (`Copy` from `#lib/components/brand/kit.ts`): the
  brand's name and words in its own voice, so nothing is shown in placeholder text; and, if it
  needs them, `draft?: Draft | null` (the whole brand: values, strategy, decisions) and
  `logo?: { light: string; dark?: string } | null` (the chosen logo for an `<img>`, and its version
  for dark grounds). The type is `SinkProps` in `index.ts`. The Components page passes all four; a
  section must still render with `name` and `copy` alone, and need not declare the other two;
- renders inside the brand's look (the page wraps it in `Theme`), so it only uses the shadcn colour
  roles and the variables of `src/app.css`, never a fixed colour, radius, shadow or duration.
