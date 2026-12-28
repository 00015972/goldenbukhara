import { cleanup } from '@testing-library/preact';
import { afterEach, vi } from 'vitest';

// Globals are off, so Testing Library's automatic cleanup does not run: do it here.
afterEach(() => {
	cleanup();
	localStorage.clear();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});
