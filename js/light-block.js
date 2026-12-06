import { Block } from './block.js';

export class LightBlock extends Block {
    powered = { R: false, G: false, B: false };

    isSolid(layer) {
        return Boolean(this.layerMask[layer] && this.powered[layer]);
    }

    setPowered(layer, lit) {
        const before = this.isSolid(layer);
        this.powered[layer] = lit;
        return before !== this.isSolid(layer);
    }
}
