import { BRANDS, act, asFetch, brandOf, state } from './lib.mjs';
const r = await act('atreum', 'export_brand', {});
console.log(r.text.slice(0, 6000));
