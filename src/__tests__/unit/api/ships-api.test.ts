import { describe, expect, test } from 'vitest';
import { GET as shipsGET } from '@/app/api/ships/route';
import { POST as selectPOST } from '@/app/api/ships/select/route';
import { POST as buyShipPOST } from '@/app/api/starbase/buy-ship/route';
import { createRequest, createMockSessionCookie } from '../../helpers/apiTestHelpers';

// Early exits that fire before any cache or database access (see TESTING.instructions.md)

describe('ship API routes — authentication and input validation', () => {
  test('shipsGet_notAuthenticated_returns401', async () => {
    const response = await shipsGET(createRequest('http://localhost/api/ships', 'GET'));
    expect(response.status).toBe(401);
  });

  test('shipsSelect_notAuthenticated_returns401', async () => {
    const response = await selectPOST(createRequest('http://localhost/api/ships/select', 'POST', { shipId: 2 }));
    expect(response.status).toBe(401);
  });

  test('buyShip_notAuthenticated_returns401', async () => {
    const response = await buyShipPOST(createRequest('http://localhost/api/starbase/buy-ship', 'POST', { shipId: 12 }));
    expect(response.status).toBe(401);
  });

  test.each([[undefined], [1.5], ['2'], [null]])('shipsSelect_invalidShipId_%s_returns400', async (shipId) => {
    const request = createRequest('http://localhost/api/ships/select', 'POST', { shipId }, await createMockSessionCookie(1));
    expect((await selectPOST(request)).status).toBe(400);
  });

  test.each([[undefined], [1.5], ['12'], [null]])('buyShip_invalidShipId_%s_returns400', async (shipId) => {
    const request = createRequest('http://localhost/api/starbase/buy-ship', 'POST', { shipId }, await createMockSessionCookie(1));
    expect((await buyShipPOST(request)).status).toBe(400);
  });
});
