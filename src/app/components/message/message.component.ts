import { Component, Input, ChangeDetectionStrategy } from "@angular/core"

@Component({
  selector: "app-message",
  templateUrl: "./message.component.html",
  styleUrl: "./message.component.scss",
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class MessageComponent {
  @Input() message: string
  @Input() type: string
}
