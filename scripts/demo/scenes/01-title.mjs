// Scene 1: the title card, a page of our own on a dark neutral ground.
import * as config from '../config.mjs';
import { cutHere, openPane, sleep } from '../lib/stage.mjs';

export const stage = null;

export const cardCss = `
	html,body{height:100%;margin:0;background:#0e0e10;color:#f4f4f2;font-family:Inter,'Inter Display',system-ui,sans-serif}
	body{display:grid;place-items:center;text-align:center}
	h1{font-size:132px;font-weight:650;letter-spacing:-0.035em;margin:0;line-height:1}
	p{font-size:38px;color:#a3a3a0;margin:36px 0 0;letter-spacing:-0.01em}
	.rise{opacity:0;transform:translateY(22px);animation:rise .9s cubic-bezier(.2,.7,.2,1) forwards}
	@keyframes rise{to{opacity:1;transform:none}}`;

export default async function title(length) {
	const pane = await openPane('01-title', { signedIn: false });
	await pane.page.setContent(`<style>${cardCss}</style><main><h1 class="rise" style="animation-delay:.35s">${config.title.name}</h1><p class="rise" style="animation-delay:1s">${config.title.line}</p></main>`);
	const cut = cutHere([pane], length);
	await sleep(length * 1000 + 300);
	return [cut];
}
