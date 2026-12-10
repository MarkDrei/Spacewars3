import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { createLockContext } from '@markdrei/ironguard-typescript-locks';
import { sessionOptions, SessionData } from '@/lib/server/session';
import { handleApiError, requireAuth, ApiError } from '@/lib/server/errors';
import { USER_LOCK } from '@/lib/server/typedLocks';
import { UserCache } from '@/lib/server/user/userCache';
import { selectShip } from '@/lib/server/ships/ShipService';

export const dynamic = 'force-dynamic';

/**
 * POST /api/ships/select  { shipId }
 * Switches the player's ship to a ship model the player owns (starter ships are always owned).
 * Not possible during a battle. Locking: USER_LOCK (4), WORLD_LOCK (6) inside the service.
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getIronSession<SessionData>(request, NextResponse.json({}), sessionOptions);
    requireAuth(session.userId);
    const userId = session.userId!;

    const body = await request.json().catch(() => null);
    const shipId: unknown = body?.shipId;
    if (!Number.isInteger(shipId)) {
      throw new ApiError(400, 'shipId must be an integer');
    }

    return await createLockContext().useLockWithAcquire(USER_LOCK, async (userContext) => {
      const user = await UserCache.getInstance2().getUserByIdWithLock(userContext, userId);
      if (!user) throw new ApiError(404, 'User not found');
      await selectShip(userContext, user, shipId as number);
      return NextResponse.json({ success: true, activeShipId: shipId });
    });
  } catch (error) {
    return handleApiError(error);
  }
}
