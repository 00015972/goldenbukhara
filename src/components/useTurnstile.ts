import { useEffect, useRef } from 'preact/hooks';

const TURNSTILE_SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

type Turnstile = {
	render: (el: HTMLElement, options: Record<string, unknown>) => string | undefined;
	reset: (widgetId?: string) => void;
	remove?: (widgetId?: string) => void;
};

const api = () => (globalThis as { turnstile?: Turnstile }).turnstile;

/**
 * Renders a Turnstile widget into `box` while `active` is true (browser only:
 * effects never run on the server). The token lives in a ref so a quick second
 * tap sees it straight away. A token can be verified once, so call `renew`
 * after every request the server has seen.
 */
export function useTurnstile(siteKey: string, active: boolean) {
	const box = useRef<HTMLDivElement>(null);
	const token = useRef<string | null>(null);
	const widgetId = useRef<string | undefined>(undefined);

	useEffect(() => {
		if (!active) return;
		let cancelled = false;
		const mount = () => {
			const ts = api();
			if (cancelled || !ts || !box.current) return;
			widgetId.current = ts.render(box.current, {
				sitekey: siteKey,
				callback: (t: string) => (token.current = t),
				'expired-callback': () => (token.current = null),
				'error-callback': () => (token.current = null),
			});
		};
		if (api()) mount();
		else {
			let script = document.querySelector<HTMLScriptElement>(`script[src="${TURNSTILE_SCRIPT}"]`);
			if (!script) {
				script = document.createElement('script');
				script.src = TURNSTILE_SCRIPT;
				script.async = true;
				document.head.appendChild(script);
			}
			script.addEventListener('load', mount);
		}
		return () => {
			cancelled = true;
			token.current = null;
			if (widgetId.current !== undefined) api()?.remove?.(widgetId.current);
			widgetId.current = undefined;
		};
	}, [active, siteKey]);

	const renew = () => {
		token.current = null;
		api()?.reset(widgetId.current);
	};

	return { box, token, renew };
}
