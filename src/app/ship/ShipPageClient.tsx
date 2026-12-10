'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useTranslations } from 'next-intl';
import AuthenticatedLayout from '@/components/Layout/AuthenticatedLayout';
import { ServerAuthState } from '@/lib/server/serverSession';
import InventorySection from '@/components/Inventory/InventorySection';
import BridgeSection from '@/components/Inventory/BridgeSection';
import ShipCard from '@/components/Ships/ShipCard';
import { fetchShips, selectShip, shipErrorKey } from '@/lib/client/services/shipModelService';
import type { ShipModelView } from '@/shared/ships';
import './ShipPage.css';

interface ShipPageClientProps {
  auth: ServerAuthState;
}

const ShipPageClient: React.FC<ShipPageClientProps> = () => {
  const t = useTranslations('ship');
  const tShips = useTranslations('ships');
  const [ships, setShips] = useState<ShipModelView[] | null>(null);
  const [message, setMessage] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  // Cross-refresh triggers: bump to force the other section to re-fetch
  const [invRefreshKey, setInvRefreshKey] = useState(0);
  const [bridgeRefreshKey, setBridgeRefreshKey] = useState(0);
  // clearSort triggers: bump to clear active sort in each section before an auto-assign drop
  const [invClearSortTrigger, setInvClearSortTrigger] = useState(0);
  const [bridgeClearSortTrigger, setBridgeClearSortTrigger] = useState(0);
  // drag-tracking used to display a global "auto drop" zone on mobile
  const [dragSource, setDragSource] = useState<{
    gridKey: string;
    row: number;
    col: number;
  } | null>(null);
  const [isDropZoneOver, setIsDropZoneOver] = useState(false);

  const loadShips = useCallback(async () => {
    const data = await fetchShips();
    if (data) setShips(data.ships);
  }, []);

  useEffect(() => {
    void fetchShips().then((data) => {
      if (data) setShips(data.ships);
    });
  }, []);

  useEffect(() => {
    // Clear message after 3 seconds when a new message is set
    if (message) {
      const timeoutId = setTimeout(() => {
        setMessage('');
      }, 3000);
      
      return () => clearTimeout(timeoutId);
    }
  }, [message]);

  const handleFly = async (shipId: number) => {
    setIsLoading(true);
    try {
      const result = await selectShip(shipId);
      if (result.ok) {
        const name = ships?.find((ship) => ship.id === shipId)?.name ?? '';
        setMessage(tShips('messages.selected', { ship: name }));
        await loadShips();
      } else {
        setMessage(tShips(shipErrorKey(result.code)));
      }
    } finally {
      setIsLoading(false);
    }
  };

  const ownedShips = ships?.filter((ship) => ship.owned) ?? [];
  const lockedShips = ships?.filter((ship) => !ship.owned) ?? [];

  return (
    <AuthenticatedLayout>
      <div className="ship-page">
        <div className="ship-container">
          <h1 className="page-heading">{t('pageHeading')}</h1>
          
          {message && (
            <div className="ship-selection-message">
              {message}
            </div>
          )}

          <InventorySection
            refreshTrigger={invRefreshKey}
            onCrossTransferDone={() => setBridgeRefreshKey((k) => k + 1)}
            onDragStart={(src) => setDragSource(src)}
            onDragEnd={() => setDragSource(null)}
            clearSortTrigger={invClearSortTrigger}
          />

          <BridgeSection
            refreshTrigger={bridgeRefreshKey}
            onCrossTransferDone={() => setInvRefreshKey((k) => k + 1)}
            onDragStart={(src) => setDragSource(src)}
            onDragEnd={() => setDragSource(null)}
            clearSortTrigger={bridgeClearSortTrigger}
          />

          {dragSource && (
            <div
              className={`auto-drop-zone ${isDropZoneOver ? 'drag-over' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDropZoneOver(true);
                e.dataTransfer.dropEffect = 'move';
              }}
              onDragLeave={() => setIsDropZoneOver(false)}
              onDrop={async (e) => {
                e.preventDefault();
                setIsDropZoneOver(false);
                if (!dragSource) return;
                // figure out which direction we need to transfer
                const direction =
                  dragSource.gridKey === 'inventory' ? 'inventoryToBridge' : 'bridgeToInventory';
                // Clear sort in the target section before the drop lands there
                if (direction === 'inventoryToBridge') {
                  setBridgeClearSortTrigger((k) => k + 1);
                } else {
                  setInvClearSortTrigger((k) => k + 1);
                }
                try {
                  const response = await fetch('/api/bridge/transfer/auto', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ direction, from: { row: dragSource.row, col: dragSource.col } }),
                  });
                  const data = await response.json();
                  if (response.ok && data.success) {
                    setMessage(t('successAutoAssigned'));
                    // trigger refresh of both sections so they reflect change
                    setInvRefreshKey((k) => k + 1);
                    setBridgeRefreshKey((k) => k + 1);
                  } else {
                    setMessage(`❌ ${data.error || t('errorTransferFailed')}`);
                  }
                } catch (err) {
                  console.error('Auto transfer error', err);
                  setMessage(t('errorTransferFailed'));
                }
                setDragSource(null);
              }}
            >
              {dragSource.gridKey === 'inventory'
                ? t('dropToAssignToBridge') 
                : t('dropToReturnToInventory')}
            </div>
          )}

          <section className="ship-selection-section">
            <h2 className="ship-section-heading">{tShips('hangarHeading')}</h2>
            <p className="ship-selection-intro">{tShips('hangarIntro')}</p>

            {ships === null ? (
              <div className="loading-message">{tShips('loading')}</div>
            ) : (
              <div className="ship-grid">
                {ownedShips.map((ship) => (
                  <ShipCard key={ship.id} ship={ship} mode="hangar" disabled={isLoading} onFly={(id) => void handleFly(id)} />
                ))}
              </div>
            )}
          </section>

          {lockedShips.length > 0 && (
            <section className="ship-selection-section">
              <h2 className="ship-section-heading">{tShips('lockedHeading')}</h2>
              <p className="ship-selection-intro">{tShips('lockedIntro')}</p>
              <div className="ship-grid">
                {lockedShips.map((ship) => (
                  <ShipCard key={ship.id} ship={ship} mode="hangar" />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </AuthenticatedLayout>
  );
};

export default ShipPageClient;
