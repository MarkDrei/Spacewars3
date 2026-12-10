'use client';

import React from 'react';
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { SHIP_STAT_KEYS, type ShipModelView } from '@/shared/ships';
import './ShipCard.css';

export interface ShipCardProps {
  ship: ShipModelView;
  /** `hangar`: Ship page (fly owned ships). `shipyard`: starbase (buy shop ships). */
  mode: 'hangar' | 'shipyard';
  /** Current iron of the player (shipyard: disables the buy button when too low). */
  iron?: number;
  /** Iron storage capacity of the player (shipyard: hint when the price does not fit). */
  ironCapacity?: number;
  disabled?: boolean;
  onFly?: (shipId: number) => void;
  onBuy?: (shipId: number) => void;
}

/** Card of one ship model: picture, name, tier, bonuses and the action that fits its status. */
const ShipCard: React.FC<ShipCardProps> = ({ ship, mode, iron = 0, ironCapacity, disabled = false, onFly, onBuy }) => {
  const t = useTranslations('ships');
  const tQuests = useTranslations('quests');
  const locale = useLocale();
  const formatIron = (amount: number) => amount.toLocaleString(locale);

  const bonuses = SHIP_STAT_KEYS.filter((key) => ship.bonuses[key] !== undefined);
  const locked = !ship.owned;

  const footer = (): React.ReactNode => {
    if (ship.active) {
      return <span className="ship-card-status ship-card-status--active">{t('status.active')}</span>;
    }
    if (ship.owned) {
      return mode === 'hangar' ? (
        <button className="ship-card-btn" onClick={() => onFly?.(ship.id)} disabled={disabled}>
          {t('actions.fly')}
        </button>
      ) : (
        <span className="ship-card-status">{t('status.owned')}</span>
      );
    }
    if (ship.acquisition.type === 'quest') {
      return (
        <span className="ship-card-status ship-card-status--quest">
          {t('status.questReward', { quest: tQuests(`quest.${ship.acquisition.questId}.title`) })}
        </span>
      );
    }
    if (ship.price === null) return null;
    if (mode === 'hangar') {
      return <span className="ship-card-status">{t('status.forSale', { amount: formatIron(ship.price) })}</span>;
    }
    const exceedsCapacity = ironCapacity !== undefined && ship.price > ironCapacity;
    return (
      <>
        <span className="ship-card-price">{t('status.price', { amount: formatIron(ship.price) })}</span>
        {exceedsCapacity && (
          <span className="ship-card-hint">{t('status.needsCapacity', { amount: formatIron(ship.price) })}</span>
        )}
        <button
          className="ship-card-btn ship-card-btn--buy"
          onClick={() => onBuy?.(ship.id)}
          disabled={disabled || iron < ship.price}
        >
          {t('actions.buy')}
        </button>
      </>
    );
  };

  return (
    <div
      className={`ship-card${ship.active ? ' ship-card--active' : ''}${locked ? ' ship-card--locked' : ''}`}
      data-testid={`ship-card-${ship.id}`}
    >
      <div className="ship-card-image">
        <Image
          src={`/assets/images/ship${ship.id}.png`}
          alt={ship.name}
          width={160}
          height={160}
          style={{ objectFit: 'contain' }}
          unoptimized
        />
        {locked && <span className="ship-card-lock" aria-hidden="true">🔒</span>}
      </div>
      <div className="ship-card-title">
        <h3 className="ship-card-name">{ship.name}</h3>
        <span className={`ship-card-tier ship-card-tier--${ship.tier}`}>
          {ship.tier === 0 ? t('tierStarter') : t('tier', { tier: ship.tier })}
        </span>
      </div>
      <ul className="ship-card-bonuses">
        {bonuses.map((key) => (
          <li key={key} className="ship-card-bonus">
            <span>{t(`stats.${key}`)}</span>
            <span className="ship-card-bonus-value">+{ship.bonuses[key]}%</span>
          </li>
        ))}
      </ul>
      <div className="ship-card-footer">{footer()}</div>
    </div>
  );
};

export default ShipCard;
