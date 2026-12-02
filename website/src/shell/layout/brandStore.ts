/**
 * Checkpoint 72 (note 131): the shell's logo and name, for drawings that are
 * not handed the shell (option 3's logo chip). Set on every shell render.
 */
let brand = { avatar: '', botName: '' }
export function rememberBrand(avatar: string, botName: string): void { brand = { avatar, botName } }
export function readBrand(): { avatar: string; botName: string } { return brand }
