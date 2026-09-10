import type { SchoolApi } from '../../shared/types/api'
declare global {
  interface Window {
    school: SchoolApi
  }
}
export {}
