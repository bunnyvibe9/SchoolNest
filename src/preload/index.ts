import { contextBridge } from 'electron'
import { schoolApi } from './api'
contextBridge.exposeInMainWorld('school', schoolApi)
