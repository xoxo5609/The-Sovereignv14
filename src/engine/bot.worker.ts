import { BotEngine } from './bot';
import { BotLevel, BotPosition } from '../types/game';

interface BotRequest {
  id: number;
  position: BotPosition;
  level: BotLevel;
  botWhite: boolean;
}

self.onmessage = (e: MessageEvent<BotRequest>) => {
  const { id, position, level, botWhite } = e.data;
  const move = BotEngine.chooseMove(position, level, botWhite);
  self.postMessage({ id, move });
};
