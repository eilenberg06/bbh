import { act, state } from './lib.mjs';
const s = await state('atreum');
const order = ['Entlastung', 'Einfachheit', 'Sorgfalt', 'Privatsphäre', 'Eigenständigkeit', 'Entscheidungsfreiheit'];
const values = order.map((v) => s.draft.chosen.values.find((x) => x.value === v));
console.log((await act('atreum', 'set_values', { values })).text);
