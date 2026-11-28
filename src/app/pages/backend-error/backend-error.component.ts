import { Component, ChangeDetectionStrategy } from "@angular/core"

import { redirectTo } from "@app/utils"

@Component({
  selector: "app-backend-error",
  templateUrl: "./backend-error.component.html",
  styleUrl: "./backend-error.component.scss",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class BackendErrorComponent {
  reloadHome() {
    redirectTo("/")
  }
}
