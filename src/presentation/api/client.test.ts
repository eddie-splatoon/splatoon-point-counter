import axios from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getApi, pollApi } from './client';

vi.mock('axios');
const mockedAxios = vi.mocked(axios);

describe('api client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedAxios.get.mockResolvedValue({ data: { imports: [] } });
  });

  it('returns the body of the response', async () => {
    await expect(getApi('/api/salmon/import')).resolves.toEqual({ imports: [] });
    expect(mockedAxios.get).toHaveBeenCalledWith('/api/salmon/import');
  });

  it('passes the request options', async () => {
    await getApi('/api/salmon/review', { params: { sessionId: 3 } });
    expect(mockedAxios.get).toHaveBeenCalledWith('/api/salmon/review', { params: { sessionId: 3 } });
  });

  it('asks not to use the cache when polling', async () => {
    await pollApi('/api/salmon/import');
    expect(mockedAxios.get).toHaveBeenCalledWith('/api/salmon/import', {
      headers: { 'Cache-Control': 'no-cache', 'Pragma': 'no-cache', 'Expires': '0' },
    });
  });

  it('throws when the request fails', async () => {
    mockedAxios.get.mockRejectedValue(new Error('offline'));
    await expect(getApi('/api/salmon/import')).rejects.toThrow('offline');
  });
});
