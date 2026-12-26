import { beforeEach, describe, expect, it, jest } from '@jest/globals';

type Options = Record<string, unknown> & {
  beforeBreadcrumb: (crumb: object) => object;
  beforeSend: (event: object) => object;
};

const mockInit = jest.fn<(options: Options) => void>();
const mockCapture = jest.fn<(error: unknown, hint?: object) => void>();
const mockSetUser = jest.fn();
const mockSetTag = jest.fn();
const mockWrap = jest.fn((root: unknown, _options: object) => ({ wrapped: root }));
const mockEnv = { sentryDsn: 'https://key@o1.ingest.sentry.io/2', appEnv: 'production' };

jest.unmock('@/lib/monitoring');
jest.mock('@/lib/env', () => ({ env: mockEnv }));
jest.mock('@sentry/react-native', () => ({
  init: (options: Options) => mockInit(options),
  captureException: (error: unknown, hint?: object) => mockCapture(error, hint),
  setUser: (user: unknown) => mockSetUser(user),
  setTag: (key: string, value: unknown) => mockSetTag(key, value),
  wrap: (root: unknown, options: object) => mockWrap(root, options),
  wrapExpoRouterErrorBoundary: (boundary: unknown) => boundary,
}));

type Monitoring = typeof import('../monitoring');

/** Loads monitoring.ts afresh, so it reads the DSN set for the test. */
function load(dsn: string): Monitoring {
  mockEnv.sentryDsn = dsn;
  let loaded: Monitoring | undefined;
  jest.isolateModules(() => {
    loaded = jest.requireActual<Monitoring>('../monitoring');
  });
  return loaded!;
}

const DSN = 'https://key@o1.ingest.sentry.io/2';
const Root = () => null;

describe('monitoring with a DSN', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('starts Sentry without personal data', () => {
    load(DSN).startMonitoring();
    expect(mockInit).toHaveBeenCalledTimes(1);
    const options = mockInit.mock.calls[0]![0];
    expect(options).toMatchObject({
      dsn: DSN,
      environment: 'production',
      sendDefaultPii: false,
      attachScreenshot: false,
      attachViewHierarchy: false,
      tracesSampleRate: 0.1,
    });
    // The scrubbers are wired in.
    const crumb = options.beforeBreadcrumb({
      category: 'touch',
      data: { path: [{ name: 'Row', label: 'Ana Ruiz' }] },
    });
    expect(JSON.stringify(crumb)).not.toContain('Ana');
    expect(options.beforeSend({ user: { id: 'u1', email: 'a@b.co' } })).toEqual({
      user: { id: 'u1' },
    });
  });

  it('reports errors Cirqlu has no words for, and not the ones people cause', () => {
    const { reportError } = load(DSN);
    reportError(new TypeError('Network request failed'));
    reportError(Object.assign(new Error('Enter a price.'), { code: '22023' }));
    reportError(Object.assign(new Error('That listing sold.'), { name: 'AppError', status: 409 }));
    expect(mockCapture).not.toHaveBeenCalled();

    const crash = new Error('undefined is not a function');
    reportError(crash, 'orders');
    expect(mockCapture).toHaveBeenLastCalledWith(crash, { tags: { feature: 'orders' } });

    reportError(
      Object.assign(new Error('Something went wrong.'), { name: 'AppError', status: 502 }),
    );
    expect(mockCapture).toHaveBeenCalledTimes(2);
  });

  it('sends a plain object as its message alone', () => {
    load(DSN).reportError({
      code: 'XX000',
      message: 'insert failed',
      details: 'Failing row contains (meet me at 5, 555-0100)',
    });
    const sent = mockCapture.mock.calls[0]![0] as Error;
    expect(sent).toBeInstanceOf(Error);
    expect(sent.message).toBe('insert failed');
    expect(JSON.stringify({ ...sent })).not.toContain('555');
  });

  it('names the account by id and campus only', () => {
    const { setMonitoringUser } = load(DSN);
    setMonitoringUser({ id: 'user-1', campusId: 'campus-1' });
    expect(mockSetUser).toHaveBeenLastCalledWith({ id: 'user-1' });
    expect(mockSetTag).toHaveBeenLastCalledWith('campus', 'campus-1');
    setMonitoringUser(null);
    expect(mockSetUser).toHaveBeenLastCalledWith(null);
    expect(mockSetTag).toHaveBeenLastCalledWith('campus', undefined);
  });

  it('wraps the root to record taps by testID, never by text', () => {
    expect(load(DSN).withMonitoring(Root)).toEqual({ wrapped: Root });
    expect(mockWrap).toHaveBeenCalledWith(Root, {
      touchEventBoundaryProps: { labelName: 'testID', extractTextFromChildren: false },
    });
  });
});

describe('monitoring without a DSN', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sends nothing', () => {
    const monitoring = load('');
    monitoring.startMonitoring();
    monitoring.reportError(new Error('boom'));
    monitoring.setMonitoringUser({ id: 'user-1', campusId: null });
    expect(monitoring.withMonitoring(Root)).toBe(Root);
    expect(mockInit).not.toHaveBeenCalled();
    expect(mockCapture).not.toHaveBeenCalled();
    expect(mockSetUser).not.toHaveBeenCalled();
    expect(mockWrap).not.toHaveBeenCalled();
  });
});
