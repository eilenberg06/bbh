// Tests for reading a profile page's facts per network, and for telling a wall from a profile.
import { describe, expect, it } from 'vitest';
import { atHandle, bioFromDescription, cleanPost, fromStructuredData, handleOf, isMissing, nameFromTitle, networkOf, wallOf, wallOfFailure } from './networks.ts';
import { choosePictures, type PagePicture } from './profile.ts';

describe('networkOf and handleOf', () => {
	it('knows the networks and writes handles like a site links to them', () => {
		expect(networkOf('https://www.instagram.com/lumenandrye/').id).toBe('instagram');
		expect(networkOf('https://twitter.com/lumenandrye').name).toBe('X');
		expect(networkOf('https://lumen-rye.example/about')).toEqual({ id: 'web', name: 'lumen-rye.example' });
		expect(handleOf('https://www.instagram.com/lumenandrye/')).toBe('instagram.com/lumenandrye');
		expect(handleOf('https://twitter.com/lumenandrye')).toBe('x.com/lumenandrye');
		expect(handleOf('https://www.youtube.com/@lumenandrye/videos')).toBe('youtube.com/@lumenandrye');
		expect(handleOf('https://www.linkedin.com/company/lumen-rye/')).toBe('linkedin.com/company/lumen-rye');
		expect(handleOf('https://www.tiktok.com/@lumenandrye')).toBe('tiktok.com/@lumenandrye');
		expect(handleOf('https://www.facebook.com/profile.php?id=123')).toBe('facebook.com/profile.php?id=123');
		expect(handleOf('https://www.instagram.com/p/C1x2y3/')).toBeUndefined();
		expect(handleOf('https://www.instagram.com/accounts/login/')).toBeUndefined();
		expect(handleOf('https://lumen-rye.example/')).toBeUndefined();
		expect(atHandle('youtube.com/@lumenandrye')).toBe('@lumenandrye');
		expect(atHandle('linkedin.com/company/lumen-rye')).toBe('@lumen-rye');
	});
});

describe('nameFromTitle', () => {
	it('drops the network from the title and keeps the handle', () => {
		expect(nameFromTitle('Lumen & Rye (@lumenandrye) • Instagram photos and videos')).toEqual({ name: 'Lumen & Rye', handle: '@lumenandrye' });
		expect(nameFromTitle('Lumen & Rye (@lumenandrye) / X')).toEqual({ name: 'Lumen & Rye', handle: '@lumenandrye' });
		expect(nameFromTitle('Lumen & Rye (@lumenandrye) | TikTok')).toEqual({ name: 'Lumen & Rye', handle: '@lumenandrye' });
		expect(nameFromTitle('Lumen & Rye - YouTube').name).toBe('Lumen & Rye');
		expect(nameFromTitle('Lumen & Rye | LinkedIn').name).toBe('Lumen & Rye');
		expect(nameFromTitle('(3) Lumen & Rye | Facebook').name).toBe('Lumen & Rye');
		expect(nameFromTitle('Instagram').name).toBeUndefined();
		// The network's own account keeps its name.
		expect(nameFromTitle('Instagram (@instagram) • Instagram photos and videos')).toEqual({ name: 'Instagram', handle: '@instagram' });
	});
});

describe('bioFromDescription', () => {
	it('takes the counts out and leaves the bio', () => {
		expect(bioFromDescription('Slow bread, baked before sunrise. Berlin-Neukölln.', 'Lumen & Rye')).toEqual({
			bio: 'Slow bread, baked before sunrise. Berlin-Neukölln.',
			counts: {}
		});
		const instagram = bioFromDescription('1,234 Followers, 56 Following, 78 Posts - See Instagram photos and videos from Lumen & Rye (@lumenandrye)', 'Lumen & Rye');
		expect(instagram.bio).toBeUndefined();
		expect(instagram.counts).toEqual({ followers: '1,234', following: '56', posts: '78' });
		const tiktok = bioFromDescription('Lumen & Rye (@lumenandrye) on TikTok | 12.3K Likes. 1.2K Followers. Slow bread, baked before sunrise.Watch the latest video from Lumen & Rye (@lumenandrye).', 'Lumen & Rye');
		expect(tiktok.bio).toContain('Slow bread, baked before sunrise');
		expect(tiktok.bio).not.toMatch(/watch|likes/i);
		expect(tiktok.counts).toMatchObject({ likes: '12.3K', followers: '1.2K' });
		expect(bioFromDescription('Share your videos with friends, family, and the world').bio).toBeUndefined();
		expect(bioFromDescription('Lumen & Rye, Berlin.', 'Lumen & Rye').bio).toBeUndefined();
	});
});

describe('cleanPost', () => {
	it('keeps the words of a post and drops the author, age, counts and buttons around them', () => {
		expect(cleanPost('X @X Nov 26 giving thanks to every oomf individually 2.2K 2.3K 15K 2.1M', 'X')).toBe('giving thanks to every oomf individually');
		expect(cleanPost('Lumen & Rye 1,204 followers 4h Rye is back on Saturday. 278 29 Comments Like Comment Share', 'Lumen & Rye')).toBe('Rye is back on Saturday.');
		expect(cleanPost('Rye is back on Saturday, 8 to 12.', 'Lumen & Rye')).toBe('Rye is back on Saturday, 8 to 12.');
	});
});

describe('wallOf', () => {
	const instagram = networkOf('https://www.instagram.com/lumenandrye/');
	const page = { status: 200, finalUrl: 'https://www.instagram.com/lumenandrye/', title: 'Lumen & Rye', text: 'Slow bread', readable: true };

	it('lets a profile through', () => {
		expect(wallOf(page, instagram)).toBeUndefined();
		// A visible profile with login buttons around it is still the profile.
		expect(wallOf({ ...page, text: 'Log in Sign up to see more' }, instagram)).toBeUndefined();
	});

	it('names each wall and says what to do instead', () => {
		const login = wallOf({ ...page, finalUrl: 'https://www.instagram.com/accounts/login/?next=%2Flumenandrye%2F', readable: false }, instagram);
		expect(login?.kind).toBe('login');
		expect(login?.note).toMatch(/upload screenshots.*paste the bio/);
		expect(wallOf({ ...page, finalUrl: 'https://www.linkedin.com/authwall?trk=x' }, networkOf('https://linkedin.com/company/x'))?.kind).toBe('login');
		expect(wallOf({ ...page, status: 999, readable: false }, networkOf('https://linkedin.com/company/x'))?.kind).toBe('refused');
		expect(wallOf({ ...page, finalUrl: 'https://consent.youtube.com/m?continue=x' }, networkOf('https://youtube.com/@x'))?.kind).toBe('consent');
		expect(wallOf({ ...page, title: 'Just a moment...', readable: false }, instagram)?.kind).toBe('robots');
		expect(wallOf({ ...page, text: 'Log in to see photos and videos from friends.', readable: false }, instagram)?.kind).toBe('login');
	});

	it('takes an empty error page for a wall, and a wrong address for none', () => {
		expect(wallOfFailure('page.goto: net::ERR_HTTP_RESPONSE_CODE_FAILURE at https://www.instagram.com/x/', instagram)?.kind).toBe('refused');
		expect(wallOfFailure('page.goto: net::ERR_TOO_MANY_REDIRECTS at https://x', instagram)?.kind).toBe('login');
		expect(wallOfFailure('page.goto: net::ERR_NAME_NOT_RESOLVED at https://nowhere.example/', instagram)).toBeUndefined();
	});

	it('tells a profile that does not exist', () => {
		expect(isMissing({ status: 404, title: '', text: '' })).toBe(true);
		expect(isMissing({ status: 200, title: 'Instagram', text: "Sorry, this page isn't available." })).toBe(true);
		expect(isMissing({ status: 200, title: 'Lumen & Rye', text: 'Slow bread' })).toBe(false);
	});
});

describe('fromStructuredData', () => {
	it('reads a ProfilePage with its organisation and posts', () => {
		const facts = fromStructuredData([
			{
				'@context': 'https://schema.org',
				'@type': 'ProfilePage',
				mainEntity: { '@type': 'Organization', name: 'Lumen & Rye', alternateName: 'lumenandrye', description: 'Slow bread.', image: { url: 'https://x/a.jpg' } },
				hasPart: []
			},
			{ '@graph': [{ '@type': 'SocialMediaPosting', articleBody: 'Rye is back on Saturday.' }] }
		]);
		expect(facts).toEqual({ name: 'Lumen & Rye', handle: '@lumenandrye', bio: 'Slow bread.', image: 'https://x/a.jpg', posts: ['Rye is back on Saturday.'] });
	});
});

describe('choosePictures', () => {
	const at = (src: string, more: Partial<PagePicture>): PagePicture => ({
		src,
		alt: '',
		width: 400,
		height: 400,
		x: 0,
		y: 0,
		w: 150,
		h: 150,
		round: false,
		inPost: false,
		hint: '',
		...more
	});

	it('finds the profile picture, the banner and the posts', () => {
		const chosen = choosePictures(
			[
				at('logo.svg', { w: 30, h: 30, width: 30, height: 30 }),
				at('banner.jpg', { y: 60, w: 1200, h: 300, width: 1500, height: 500 }),
				at('avatar.jpg', { y: 300, round: true, alt: "lumenandrye's profile picture", hint: "lumenandrye's profile picture" }),
				at('post-2.jpg', { y: 900, x: 400, w: 300, h: 300, inPost: true, alt: 'A rye loaf' }),
				at('post-1.jpg', { y: 900, x: 0, w: 300, h: 300, inPost: true }),
				at('face.jpg', { y: 1200, w: 40, h: 40, width: 80, height: 80, round: true })
			],
			1280
		);
		expect(chosen).toEqual([
			{ role: 'avatar', src: 'avatar.jpg', alt: "lumenandrye's profile picture" },
			{ role: 'banner', src: 'banner.jpg', alt: '' },
			{ role: 'post', src: 'post-1.jpg', alt: '' },
			{ role: 'post', src: 'post-2.jpg', alt: 'A rye loaf' }
		]);
	});
});
