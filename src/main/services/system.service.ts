import { SystemRepository } from '../repositories/system.repository'
import type { SystemStatus } from '../../shared/types/api'
export class SystemService {
  constructor(
    private readonly repository: SystemRepository,
    private readonly version: string,
  ) {}
  status(): SystemStatus {
    return {
      initialized: this.repository.isInitialized(),
      ...this.repository.context(),
      version: this.version,
    }
  }
}
