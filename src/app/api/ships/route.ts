import { NextRequest, NextResponse } from 'next/server';
import { getIronSession } from 'iron-session';
import { createLockContext } from '@markdrei/ironguard-typescript-locks';
import { sessionOptions, SessionData } from '@/lib/server/session';
import { handleApiError, requireAuth, ApiError } from '@/lib/server/errors';
import { USER_LOCK } from '@/lib/server/typedLocks';
import { UserCache } from '@/lib/server/user/userCache';
import { getShipViews } from '@/lib/server/ships/ShipService';

export const dynamic = 'force-dynamic';

/**
 * GET /api/ships
 * All ship models with price and the player's status (owned, active), plus the player's iron.
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getIronSession<SessionData>(request, NextResponse.json({}), sessionOptions);
    requireAuth(session.userId);
    const userId = session.userId!;

    return await createLockContext().useLockWithAcquire(USER_LOCK, async (userContext) => {
      const user = await UserCache.getInstance2().getUserByIdWithLock(userContext, userId);
      if (!user) throw new ApiError(404, 'User not found');
      const { ships, activeShipId } = await getShipViews(userContext, user);
      return NextResponse.json({ ships, activeShipId, iron: Math.floor(user.iron) });
    });
  } catch (error) {
    return handleApiError(error);
  }
}
