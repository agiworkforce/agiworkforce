import { Check, Cloud, Cpu, Download, FolderOpen, Lock, MessageSquare, Plus } from 'lucide-react';
import { ChevronDown, ChevronRight, Mic, Send } from 'lucide-react';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { Piece } from '@/features/site/features/kit';
import styles from './pieces.module.css';

/* Parts of the phone app at the size a hand meets them. */

export function LocalPiece() {
  return (
    <Piece label="The message box of a Local chat" bare>
      <div className={styles['local']}>
        <span className={styles['mode']}>
          <span data-on="">
            <Cpu />
            Local
          </span>
          <span>
            <Cloud />
            Cloud
          </span>
        </span>
        <div className={styles['composer']}>
          <span>Type or hold to talk</span>
          <span>
            <Plus />
            <AgiMark size={18} />
            <b>Auto</b>
            <ChevronDown />
            <Mic />
            <i>
              <Send />
            </i>
          </span>
        </div>
      </div>
    </Piece>
  );
}

const MODEL_ROWS = [
  { name: 'AGI Standard', where: 'Local', state: 'Ready', icon: Check },
  { name: 'Another local model', where: 'Local', state: 'Download', icon: Download },
  { name: 'Auto', where: 'Cloud', state: 'Sign in', icon: Lock },
] as const;

export function ModelsPiece() {
  return (
    <Piece label="The states a model can be in" bare>
      <ul className={styles['rows']}>
        {MODEL_ROWS.map(({ name, where, state, icon: Icon }) => (
          <li key={name}>
            <span>
              <b>{name}</b>
              {where}
            </span>
            <span>
              {state}
              <Icon />
            </span>
          </li>
        ))}
      </ul>
    </Piece>
  );
}

const DRAWER = [
  { name: 'Projects', icon: FolderOpen },
  { name: 'Launch demo notes', icon: MessageSquare },
  { name: 'Trip packing list', icon: MessageSquare },
  { name: 'Weekly plan', icon: MessageSquare },
] as const;

export function DrawerPiece() {
  return (
    <Piece label="Projects and recent chats" bare>
      <ul className={styles['drawer']}>
        {DRAWER.map(({ name, icon: Icon }, index) => (
          <li key={name} data-on={index === 0 || undefined}>
            <Icon />
            {name}
          </li>
        ))}
      </ul>
    </Piece>
  );
}

const SETTINGS = ['Appearance', 'Data controls', 'App Lock', 'Safety'] as const;

export function SettingsPiece() {
  return (
    <Piece label="Settings on the phone" bare>
      <ul className={styles['settings']}>
        {SETTINGS.map((name) => (
          <li key={name}>
            {name}
            <ChevronRight />
          </li>
        ))}
      </ul>
    </Piece>
  );
}
