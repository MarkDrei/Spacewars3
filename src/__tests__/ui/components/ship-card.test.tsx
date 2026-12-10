import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import ShipCard from '@/components/Ships/ShipCard';
import { getShipModel, getShipPrice, type ShipModelView } from '@/shared/ships';

// Keys instead of texts; parameters appended so the tests can see them
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) =>
    params ? `${key}(${Object.values(params).join(',')})` : key,
  useLocale: () => 'en',
}));

function view(id: number, status: Partial<Pick<ShipModelView, 'owned' | 'active'>> = {}): ShipModelView {
  const model = getShipModel(id)!;
  return { ...model, price: getShipPrice(model), owned: false, active: false, ...status };
}

describe('ShipCard', () => {
  it('shipCard_shipWithBonuses_showsNameTierAndEveryBonus', () => {
    render(<ShipCard ship={view(19)} mode="hangar" />);

    expect(screen.getByText('Arclight')).toBeInTheDocument();
    expect(screen.getByText('tier(4)')).toBeInTheDocument();
    expect(screen.getByText('stats.energyWeaponDamage')).toBeInTheDocument();
    expect(screen.getByText('+7%')).toBeInTheDocument();
    expect(screen.getByText('+5%')).toBeInTheDocument();
  });

  it('shipCard_ownedShipInHangar_flyButtonCallsOnFly', () => {
    const onFly = vi.fn();
    render(<ShipCard ship={view(2, { owned: true })} mode="hangar" onFly={onFly} />);

    fireEvent.click(screen.getByRole('button', { name: 'actions.fly' }));

    expect(onFly).toHaveBeenCalledWith(2);
  });

  it('shipCard_activeShip_showsActiveStatusWithoutButton', () => {
    render(<ShipCard ship={view(1, { owned: true, active: true })} mode="hangar" />);

    expect(screen.getByText('status.active')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('shipCard_missionShip_showsMissionInsteadOfPrice', () => {
    render(<ShipCard ship={view(17)} mode="hangar" />);

    expect(screen.getByText('status.questReward(quest.c4_head_of_the_serpent.title)')).toBeInTheDocument();
  });

  it('shipCard_shipyardNotEnoughIron_buyButtonDisabled', () => {
    render(<ShipCard ship={view(12)} mode="shipyard" iron={100} ironCapacity={5000} onBuy={vi.fn()} />);

    expect(screen.getByRole('button', { name: 'actions.buy' })).toBeDisabled();
  });

  it('shipCard_shipyardEnoughIron_buyButtonCallsOnBuy', () => {
    const onBuy = vi.fn();
    render(<ShipCard ship={view(12)} mode="shipyard" iron={4000} ironCapacity={5000} onBuy={onBuy} />);

    fireEvent.click(screen.getByRole('button', { name: 'actions.buy' }));

    expect(onBuy).toHaveBeenCalledWith(12);
  });

  it('shipCard_priceAboveIronCapacity_showsCapacityHint', () => {
    render(<ShipCard ship={view(16)} mode="shipyard" iron={0} ironCapacity={5000} />);

    expect(screen.getByText('status.needsCapacity(200,000)')).toBeInTheDocument();
  });
});
