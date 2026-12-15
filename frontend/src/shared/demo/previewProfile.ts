type PreviewStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const LEGACY_NAME_KEY = 'sopiskill.preview.name'
const LEGACY_AVATAR_KEY = 'sopiskill.preview.avatar'

function key(userId: string, field: 'name' | 'avatar') {
  return `sopiskill.preview.${userId}.${field}`
}

export function readPreviewName(userId: string, storage: PreviewStorage = localStorage) {
  return storage.getItem(key(userId, 'name'))
}

export function writePreviewName(userId: string, name: string, storage: PreviewStorage = localStorage) {
  storage.setItem(key(userId, 'name'), name)
}

export function readPreviewAvatar(userId: string, storage: PreviewStorage = localStorage) {
  return storage.getItem(key(userId, 'avatar'))
}

export function writePreviewAvatar(userId: string, avatar: string, storage: PreviewStorage = localStorage) {
  storage.setItem(key(userId, 'avatar'), avatar)
}

export function clearLegacyPreviewProfile(storage: PreviewStorage = localStorage) {
  storage.removeItem(LEGACY_NAME_KEY)
  storage.removeItem(LEGACY_AVATAR_KEY)
}
