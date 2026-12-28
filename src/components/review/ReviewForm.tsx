import type { TargetedEvent } from 'preact';
import { useRef, useState } from 'preact/hooks';
import { TURNSTILE_ERROR } from '../../lib/orderCopy';
import type { FieldErrors } from '../../lib/validation';
import { useTurnstile } from '../useTurnstile';

/** Spec §6 copy. */
export const REVIEW_CONSENT_LABEL = 'Golden Bukhara may publish my review with my first name';
export const REVIEW_THANKS = 'Thank you. Your review will appear once we have read it.';

const NETWORK_ERROR = 'We could not send your review. Please check your connection and try again.';
const SERVER_ERROR = 'Something went wrong on our side. Please try again in a moment.';

const FIELD_IDS: Record<string, string> = { authorName: 'r-name', context: 'r-context', body: 'r-body', consent: 'r-consent' };

const label = 'font-weight:700;font-size:15px';
const input = 'min-height:50px;padding:0 14px;border-radius:12px;border:1.5px solid #B89A72;background:#FFFFFF;font-size:16px;color:#2E1C14;box-sizing:border-box';
const fieldErrorStyle = 'margin:0;color:#8A1F1A;font-weight:700;font-size:14.5px';

type Fields = { authorName: string; context: string; body: string; consent: boolean };

/** The Leave a review form (spec §6). Reviews are stored as pending until the owner approves them. */
export default function ReviewForm({ turnstileSiteKey }: { turnstileSiteKey: string }) {
	const [fields, setFields] = useState<Fields>({ authorName: '', context: '', body: '', consent: false });
	const [errors, setErrors] = useState<FieldErrors>({});
	const [message, setMessage] = useState<string | null>(null);
	const [sent, setSent] = useState(false);
	const inFlight = useRef(false);
	const turnstile = useTurnstile(turnstileSiteKey, !sent);

	const setText = (key: 'authorName' | 'context' | 'body') => (e: TargetedEvent<HTMLInputElement | HTMLTextAreaElement>) =>
		setFields((f) => ({ ...f, [key]: e.currentTarget.value }));

	async function submit(e: Event) {
		e.preventDefault();
		if (inFlight.current) return;
		setErrors({});
		setMessage(null);
		if (!turnstile.token.current) return setErrors({ turnstile: TURNSTILE_ERROR });

		inFlight.current = true;
		try {
			const res = await fetch('/api/reviews', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					authorName: fields.authorName,
					context: fields.context || undefined,
					body: fields.body,
					consent: fields.consent,
					turnstileToken: turnstile.token.current,
				}),
			});
			const data: unknown = await res.json().catch(() => null);
			if (res.status === 201) {
				setSent(true);
				return;
			}
			turnstile.renew();
			const errs = (data as { errors?: FieldErrors } | null)?.errors;
			if (res.status === 400 && errs && Object.keys(errs).length > 0) setErrors(errs);
			else setMessage((data as { message?: string } | null)?.message ?? SERVER_ERROR);
		} catch {
			turnstile.renew();
			setMessage(NETWORK_ERROR);
		} finally {
			inFlight.current = false;
		}
	}

	if (sent) {
		return (
			<p role="status" style="margin:0;padding:22px 26px;border-radius:20px;background:#D8EFE5;color:#1B5A47;font-size:18px;line-height:1.6;font-weight:700">
				{REVIEW_THANKS}
			</p>
		);
	}

	const describe = (key: string) => (errors[key] ? { 'aria-invalid': 'true' as const, 'aria-describedby': `err-${FIELD_IDS[key]}` } : {});
	const fieldError = (key: string) =>
		errors[key] ? (
			<p id={`err-${FIELD_IDS[key]}`} style={fieldErrorStyle}>
				{errors[key]}
			</p>
		) : null;
	const alerts = [...(message ? [message] : []), ...Object.entries(errors).filter(([k]) => !(k in FIELD_IDS)).map(([, v]) => v)];

	return (
		<form noValidate onSubmit={submit} style="display:flex;flex-direction:column;gap:18px">
			<div style="display:flex;flex-direction:column;gap:6px">
				<label for="r-name" style={label}>
					Name (first name and last initial)
				</label>
				<input id="r-name" type="text" autocomplete="given-name" maxLength={60} value={fields.authorName} onInput={setText('authorName')} style={input} {...describe('authorName')} />
				{fieldError('authorName')}
			</div>
			<div style="display:flex;flex-direction:column;gap:6px">
				<label for="r-context" style={label}>
					Dish or event (optional)
				</label>
				<input id="r-context" type="text" maxLength={80} value={fields.context} onInput={setText('context')} style={input} {...describe('context')} />
				{fieldError('context')}
			</div>
			<div style="display:flex;flex-direction:column;gap:6px">
				<label for="r-body" style={label}>
					Your review
				</label>
				<textarea
					id="r-body"
					rows={6}
					maxLength={600}
					value={fields.body}
					onInput={setText('body')}
					style="padding:12px 14px;border-radius:12px;border:1.5px solid #B89A72;background:#FFFFFF;font-size:16px;line-height:1.5;color:#2E1C14;resize:vertical;box-sizing:border-box"
					{...describe('body')}
				></textarea>
				<p style="margin:0;font-size:14px;color:#6E5646">{fields.body.length} / 600 characters</p>
				{fieldError('body')}
			</div>
			<div style="display:flex;flex-direction:column;gap:6px">
				<label for="r-consent" style="display:flex;align-items:flex-start;gap:12px;min-height:44px;font-size:16px;line-height:1.5;cursor:pointer">
					<input
						id="r-consent"
						type="checkbox"
						checked={fields.consent}
						onChange={(e) => setFields((f) => ({ ...f, consent: e.currentTarget.checked }))}
						style="width:24px;height:24px;margin:0;flex:0 0 auto;accent-color:#B3302A"
						{...describe('consent')}
					/>
					{REVIEW_CONSENT_LABEL}
				</label>
				{fieldError('consent')}
			</div>
			<div ref={turnstile.box} style="min-height:65px"></div>
			<div aria-live="assertive">
				{alerts.length > 0 && (
					<div role="alert" style="padding:14px 16px;border-radius:14px;background:#FFFFFF;border:2px solid #B3302A;color:#8A1F1A;font-weight:700;font-size:15.5px">
						{alerts.map((a) => (
							<p key={a} style="margin:0">
								{a}
							</p>
						))}
					</div>
				)}
			</div>
			<button type="submit" style="align-self:flex-start;min-height:56px;padding:0 36px;border-radius:999px;border:0;background:#B3302A;color:#FFF5E6;font-weight:700;font-size:18px">
				Send review
			</button>
		</form>
	);
}
