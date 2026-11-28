import { Component, Inject, ChangeDetectionStrategy } from "@angular/core"

import { ConfigurationBaseComponent } from "@app/configuration-base/configuration-base.component"
import {
  AuthenticationService,
  BiometricService,
  EventService,
  LoaderService,
  MonitoringService
} from "@app/services"

import { CdkDragDrop, CdkDragStart, moveItemInArray } from "@angular/cdk/drag-drop"
import { MatDialog } from "@angular/material/dialog"
import { QuestionDialogComponent } from "@app/components/question-dialog/question-dialog.component"
import { Location } from "@app/models"
import { NotificationService } from "@app/services"
import { AUTHENTICATION_SERVICE } from "@app/tokens"
import { configureBackend, redirectTo } from "@app/utils"
import { environment } from "@environments/environment"
import { compareVersions, LocationVersion, parseVersion } from "../../models/version"
import {
  LocationTestResult,
  saveLocations,
  setSelectedLocationId,
  syncSelectedLocationId,
  testLocation
} from "./location"

@Component({
  selector: "location-list",
  templateUrl: "./location-list.component.html",
  styleUrls: ["./location-list.component.scss"],
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false
})
export class LocationListComponent extends ConfigurationBaseComponent {
  isMultiLocation = environment.isMultiLocation
  locations: Location[]
  serverLatestVersion: LocationVersion | null = null
  selectedLocationId: string
  testResults: Map<string, LocationTestResult> = new Map()
  showApiLink = environment.showApiLink
  biometricAvailable = false

  isDragging = false

  constructor(
    @Inject(AUTHENTICATION_SERVICE)
    public authenticationService: AuthenticationService,
    @Inject("EventService") public eventService: EventService,
    @Inject("LoaderService") public loader: LoaderService,
    @Inject("MonitoringService") public monitoringService: MonitoringService,
    @Inject("NotificationService")
    public notificationService: NotificationService,
    @Inject("BiometricService")
    public biometricService: BiometricService,

    public dialog: MatDialog
  ) {
    super(eventService, loader, monitoringService)

    this.locations = JSON.parse(localStorage.getItem("locations")) || []
    this.selectedLocationId = localStorage.getItem("selectedLocationId")

    this.serverLatestVersion = this.getServerLatestVersion(false)
    this.biometricService.isAvailable().then(result => (this.biometricAvailable = result))
  }

  getLocationKey(index: number): string {
    if (this.locations) {
      return this.locations[index].id
    }
  }

  isRegistered(locationId: string): boolean {
    if (!locationId) {
      return null
    }

    return !!this.authenticationService.getDeviceToken(locationId)
  }

  isUnregisterDisabled(locationId: string): boolean {
    return this.selectedLocationId === locationId && this.authenticationService.isLoggedIn()
  }

  isNotificationEnabled(locationId: string): boolean {
    if (!locationId) {
      return null
    }

    return this.notificationService.isEnabled(locationId)
  }

  isBiometricEnabled(locationId: string): boolean | null {
    if (!locationId || !this.biometricAvailable) {
      return null
    }

    return this.biometricService.isBiometricEnabled(locationId)
  }

  getServerLatestVersion(prerelease: boolean): LocationVersion {
    // GitHub API for arpi_server releases
    const apiUrl = "https://api.github.com/repos/ArPIHomeSecurity/arpi_server/releases"
    const xhr = new XMLHttpRequest()
    xhr.open("GET", apiUrl, false) // synchronous request for simplicity
    xhr.send()
    if (xhr.status !== 200) {
      console.warn("Failed to fetch server version")
      return null
    }
    const releases = JSON.parse(xhr.responseText)
    for (const release of releases) {
      if ((prerelease && release.prerelease) || (!prerelease && !release.prerelease)) {
        return parseVersion(release.tag_name)
      }
    }
    return null
  }

  upgradeAvailable(location: Location): boolean {
    if (location.version && this.serverLatestVersion) {
      return compareVersions(location.version, this.serverLatestVersion) < 0
    }
    return false
  }

  isActive(index: number): boolean {
    if (index < 0 || index >= this.locations.length) {
      return false
    }

    return this.locations[index].id === this.selectedLocationId
  }

  executeLocationTest(location: Location): void {
    this.testResults.set(location.id, new LocationTestResult())
    testLocation(location).subscribe(result => {
      this.testResults.set(location.id, result)

      location.version = result.primaryVersion || result.secondaryVersion || location.version
      location.boardVersion =
        result.primaryBoardVersion || result.secondaryBoardVersion || location.boardVersion

      // update location in the list
      const index = this.locations.findIndex(x => x.id === location.id)
      if (index >= 0) {
        this.locations[index] = location
      }

      this.onSave()
    })
  }

  getTestResult(locationId: string): LocationTestResult {
    return this.testResults.get(locationId) || null
  }

  isLocationActive(index: number): boolean {
    return this.selectedLocationId === this.locations[index].id
  }

  onTextChanged($event: Event) {
    // trimming the input value
    const target = $event.target as HTMLInputElement
    target.value = target.value.trim()
  }

  onLogin(locationId: string) {
    setSelectedLocationId(locationId)
    redirectTo("/login")
  }

  onSave() {
    saveLocations(this.locations)
    this.selectedLocationId = syncSelectedLocationId(this.locations)

    configureBackend().then(() => {
      console.log("Backend configured")
      this.eventService.connect()
    })
  }

  onDragStarted(event: CdkDragStart<string[]>) {
    this.isDragging = true
  }

  onDrop(event: CdkDragDrop<string[]>) {
    this.isDragging = false

    // hack dnd
    const locations = this.locations.slice()
    this.locations = []
    moveItemInArray(locations, event.previousIndex, event.currentIndex)
    locations.forEach((location, index) => {
      location.order = index
    })
    setTimeout(() => {
      this.locations = locations
      this.onSave()
    }, 0)
  }

  openDeleteDialog(locationId: string) {
    const location = this.locations.find(x => x.id === locationId)
    const dialogRef = this.dialog.open(QuestionDialogComponent, {
      width: "450px",
      data: {
        title: $localize`:@@delete location:Delete Location`,
        message: $localize`:@@delete location message:Are you sure you want to delete the location "${location.name}"?`,
        options: [
          {
            id: "ok",
            text: $localize`:@@delete:Delete`,
            color: "warn"
          },
          {
            id: "cancel",
            text: $localize`:@@cancel:Cancel`
          }
        ]
      }
    })

    dialogRef.afterClosed().subscribe(result => {
      if (result === "ok") {
        this.locations = this.locations.filter(x => x.id !== locationId)
        this.onSave()
      }
    })
  }

  openUnregisterDialog(locationId: string) {
    const dialogRef = this.dialog.open(QuestionDialogComponent, {
      width: "450px",
      data: {
        title: $localize`:@@unregister device:Unregister device`,
        message: $localize`:@@unregister device message:Are you sure you want to unregister this device?`,
        options: [
          {
            id: "ok",
            text: $localize`:@@unregister:Unregister`,
            color: "warn"
          },
          {
            id: "cancel",
            text: $localize`:@@cancel:Cancel`
          }
        ]
      }
    })

    dialogRef.afterClosed().subscribe(result => {
      if (result === "ok") {
        this.authenticationService.unRegisterDevice(locationId)
      }
    })
  }
}
