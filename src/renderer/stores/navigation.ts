import { writable, get } from 'svelte/store'
export const dirty = writable(false)
export function allowLeave() {
  if (!get(dirty)) return true
  if (!window.confirm('มีข้อมูลที่ยังไม่ได้บันทึก ต้องการทิ้งการแก้ไขหรือไม่?')) return false
  dirty.set(false)
  return true
}
export function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (get(dirty)) {
    event.preventDefault()
    event.returnValue = ''
  }
}
