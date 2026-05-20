type NetworkCallback = (isOnline: boolean) => void;

class NetworkStatus {
  private listeners: NetworkCallback[] = [];
  private _isOnline: boolean = navigator.onLine;

  constructor() {
    window.addEventListener('online', () => this.setOnline(true));
    window.addEventListener('offline', () => this.setOnline(false));
  }

  get isOnline(): boolean {
    return this._isOnline;
  }

  private setOnline(online: boolean) {
    this._isOnline = online;
    this.listeners.forEach(cb => cb(online));
  }

  subscribe(callback: NetworkCallback) {
    this.listeners.push(callback);
    return () => {
      this.listeners = this.listeners.filter(cb => cb !== callback);
    };
  }
}

export const networkStatus = new NetworkStatus();
