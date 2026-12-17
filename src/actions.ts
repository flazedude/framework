import type { Block, Kind, Position } from './model'
import type { Anchor } from './ui'

export type BlockAction =
  | 'edit'
  | 'rename'
  | 'replace'
  | 'download'
  | 'expand'
  | 'board'
  | 'duplicate'
  | 'delete'
  | 'copy'
  | 'extract'
  | 'animate'
  | 'reference'
  | 'generate'
export type Menu =
  | { type: 'block'; id: string; anchor: Anchor }
  | { type: 'add'; source?: string; near?: Position; anchor: Anchor; right?: boolean }
  | { type: 'project' | 'settings' | 'zoom'; anchor: Anchor }
export type BoardAPI = {
  center: () => Position
  frame: (blocks?: Block[]) => void
  reveal: (b: Block) => void
  zoom: (val: number) => void
}
export type AddBlock = (kind: Kind, near?: Position, source?: string, assetId?: string) => void
