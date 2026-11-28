/**
 * Plays a transition again from its start. A transition only runs when a value changes, so a
 * replay first jumps to the start with transitions switched off, waits for the browser to draw
 * that, then sets the end with transitions on. Before the page runs scripts (and on paper) the
 * end state shows, so a still picture of the page has everything in place.
 */
export class Replay {
	/** 0 at the start, 1 at the end. */
	at = $state(1);
	/** False while jumping back to the start, so nothing animates on the way back. */
	moving = $state(true);
	#frame = 0;

	play() {
		cancelAnimationFrame(this.#frame);
		this.moving = false;
		this.at = 0;
		// Two frames: the first lets the start state be styled, the second is drawn from it.
		this.#frame = requestAnimationFrame(() => {
			this.#frame = requestAnimationFrame(() => {
				this.moving = true;
				this.at = 1;
			});
		});
	}

	stop() {
		cancelAnimationFrame(this.#frame);
	}
}
