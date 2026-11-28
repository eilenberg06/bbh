# Kitchen sink sections

Every `.svelte` file in this folder is one section of the kit's Components page (`/kit/components`)
and is found by itself. A section file:

- declares itself in a module script:
  `<script lang="ts" module>export const section = { id: 'forms', title: 'Forms', order: 20 };</script>`
  (`order` sorts the page; use the number your work package was given);
- takes the props `{ name: string; copy: Copy }` (`Copy` from `#lib/components/brand/kit.ts`): the
  brand's name and words in its own voice, so nothing is shown in placeholder text;
- renders inside the brand's look (the page wraps it in `Theme`), so it only uses the shadcn colour
  roles and the variables of `src/app.css`, never a fixed colour, radius, shadow or duration.
