import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { CreatorGuardService } from './auth-creator-guard.service';

@Injectable({
  providedIn: 'root'
})
export class AuthGuardService {
  constructor(private creatorGuard: CreatorGuardService) { }

  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot) {
    return this.creatorGuard.canActivate(route, state);
  }
}
