// AI-generated (Claude)
import { expect, it, vi } from 'vitest';
import { usePhotoPromotion } from '../src/hooks/use-photo-promotion';

const mock = vi.hoisted(() => ({
  state: { data: { path: 'log' }, dataUpdatedAt: 1 },
  onState: (_state: string) => {},
  redoDepth: 0,
  session: 1,
  promote: vi.fn(() => 1),
  persist: vi.fn(),
  invalidate: vi.fn(),
  lookup: vi.fn(async () => [{ local: 'a', cloud: 'b' }]),
}));

vi.mock('react', () => ({ useEffect: (effect: () => void) => effect() }));
vi.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_name: string, handler: typeof mock.onState) => {
      mock.onState = handler;
      return { remove: vi.fn() };
    },
  },
}));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ getQueryState: () => mock.state, invalidateQueries: mock.invalidate }),
}));
vi.mock('../modules/ssrf-core/src', () => ({
  localPhotoLinks: () => ['ssrf-photos://v1/local/a'],
  promotePhotoLinks: mock.promote,
  getHistoryState: () => ({ redoDepth: mock.redoDepth }),
}));
vi.mock('@/lib/diagnostics', () => ({ recordProblem: vi.fn() }));
vi.mock('@/lib/logbook-load', () => ({ ensureLogbookLoaded: async () => undefined }));
vi.mock('@/lib/logbook-persist', () => ({
  logbookStamp: () => mock.session,
  sameLogbook: (stamp: number) => stamp === mock.session,
  unchangedSince: () => true,
  flush: vi.fn(async () => {}),
  markChanged: mock.persist,
}));
vi.mock('@/lib/dive-photos', () => ({
  photos: { access: async () => 'full', lookup: mock.lookup },
}));

it('saves on open and foreground, preserving redo and ignoring stale same-path lookups', async () => {
  const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
  usePhotoPromotion(1);
  await settle();
  expect(mock.promote).toHaveBeenCalledWith({
    'ssrf-photos://v1/local/a': 'ssrf-photos://v1/cloud/b',
  });
  expect(mock.persist).toHaveBeenCalledTimes(1);
  mock.onState('background');
  mock.onState('active');
  await settle();
  expect(mock.persist).toHaveBeenCalledTimes(2);
  expect(mock.invalidate).toHaveBeenCalledTimes(2);

  mock.redoDepth = 1;
  mock.onState('active');
  await settle();
  expect(mock.lookup).toHaveBeenCalledTimes(2);
  mock.redoDepth = 0;
  mock.lookup.mockImplementationOnce(async () => {
    mock.session = 2;
    return [{ local: 'a', cloud: 'b' }];
  });
  mock.onState('active');
  await settle();
  expect(mock.lookup).toHaveBeenCalledTimes(3);
  expect(mock.promote).toHaveBeenCalledTimes(2);
});
