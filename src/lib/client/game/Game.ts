// Main Game class
import { World } from './World';
import { GameRenderer } from '../renderers/GameRenderer';
import { Ship } from './Ship';
import { WorldData, TargetingLine, InterceptionLines } from '@shared/types/gameTypes';
import { setShipDirection, interceptTarget, navigateShip, NavigateResponse } from '../services/navigationService';
import { getShipStats } from '../services/shipStatsService';
import { InterceptCalculator } from './InterceptCalculator';
import { SpaceObjectOld } from './SpaceObject';
import { collectionService } from '../services/collectionService';
import { calculateToroidalDistance, toroidalHeadingDegrees } from '@shared/physics';
import { STARBASE_DOCK_RANGE } from '@/shared/starbases';
import { HAIL_RANGE, type ContactId } from '@/shared/quests/npcArchetypes';
import { debugState } from '../debug/debugState';
import { InterceptionLineRenderer } from '../renderers/InterceptionLineRenderer';
import { isAttackAllowed } from '@shared/utils/levelUtils';
import { CanvasStrings, defaultCanvasStrings } from './canvasStrings';
import { projectWorldData } from './worldProjection';
import { getTimeMultiplier } from '../timeMultiplier';

export class Game {
  private world: World;
  private renderer: GameRenderer;
  private interceptionRenderer: InterceptionLineRenderer;
  // private lastTimestamp: number = 0; // REMOVED: No longer needed without client physics
  private running: boolean = false;
  /** Pending animation frame; cancelled in stop() so a quick stop()/start() never runs two loops. */
  private frameId: number | null = null;
  private readonly loop = () => this.gameLoop();
  /** Last server snapshot; projected to the current time in every frame. */
  private serverWorld: { data: WorldData; playerShipId?: number } | null = null;
  private ctx: CanvasRenderingContext2D;
  private ship: Ship;
  private refetchWorldData?: () => void; // Function to refresh world data from server
  private targetingLine: TargetingLine | null = null;
  private interceptionLines: InterceptionLines | null = null;
  private onNavigationCallback?: (navigation?: Pick<NavigateResponse, 'angle' | 'speed'>) => void; // Callback for when navigation happens
  private onAttackSuccessCallback?: () => void; // Callback for when attack succeeds
  private onAttackFailedCallback?: (error: string) => void; // Callback for when attack fails
  private onHarvestCallback?: (result: { success: boolean; ironReward?: number; objectType?: string; error?: string }) => void; // Callback for harvest result
  private canvasStrings: CanvasStrings = defaultCanvasStrings;
  private teleportClickMode: boolean = false;
  private attackClickMode: boolean = false;
  private mobileInteractionMode: boolean = false;
  private mobileInfoMode: boolean = false;
  private selectedMobileObjectId?: number;
  private onTeleportClickCallback: ((x: number, y: number) => void) | null = null;
  private onStarbaseEntryCallback: ((starbaseId: number) => void) | null = null;
  private onContactHailCallback: ((contactId: ContactId) => void) | null = null;
  private playerLevel: number = 1;

  constructor(canvas: HTMLCanvasElement) {
    // Initialize the canvas context
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not get 2D context from canvas');
    }
    this.ctx = context;
    
    // Initialize the world - start empty since we'll get data from server
    this.world = new World(false);
    
    // Create a dummy ship initially (will be replaced by server data)
    this.ship = this.world.getShip();
    
    // Initialize the renderer
    this.renderer = new GameRenderer(this.ctx, canvas, this.world);
    
    // Initialize the interception line renderer
    this.interceptionRenderer = new InterceptionLineRenderer(this.ctx);
    
    // Initialize click handlers
    this.initializeClickHandler(canvas);
  }
  
  // Add a getter for the world
  public getWorld(): World {
    return this.world;
  }
  
  private mouseX: number = 0;
  private mouseY: number = 0;

  // Initialize click handler
  private initializeClickHandler(canvas: HTMLCanvasElement): void {
    // Handle click events
    canvas.addEventListener('click', (event) => {
      // Get the mouse coordinates relative to the canvas
      const rect = canvas.getBoundingClientRect();
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;
      
      // Scale coordinates to match canvas logical size
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const logicalX = mouseX * scaleX;
      const logicalY = mouseY * scaleY;
      
      // Update mouse position for consistent coordinate handling
      this.mouseX = logicalX;
      this.mouseY = logicalY;
      
      // Handle teleport click mode first
      if (this.teleportClickMode && this.onTeleportClickCallback) {
        const ship = this.world.getShip();
        const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
        const worldScale = this.renderer.getWorldScale();
        const centerX = canvas.width / 2; // physical pixels
        const centerY = canvas.height / 2; // physical pixels
        const dx = (logicalX - centerX) / (dpr * worldScale); // world units
        const dy = (logicalY - centerY) / (dpr * worldScale); // world units
        const worldX = Math.max(0, Math.min(5000, ship.getX() + dx));
        const worldY = Math.max(0, Math.min(5000, ship.getY() + dy));
        this.onTeleportClickCallback(worldX, worldY);
        this.teleportClickMode = false; // exit click mode after use
        return; // don't process normal click
      }

      const tappedObject = this.getTappedObject();

      if (this.mobileInteractionMode && this.mobileInfoMode) {
        this.handleMobileInfoTap(canvas, logicalX, logicalY, tappedObject);
        return;
      }

      this.handleResolvedTap(canvas, logicalX, logicalY, tappedObject);

      if (this.mobileInteractionMode) {
        this.clearMobileInfoSelection();
      }
    });

    // Handle mouse move events for hover detection
    canvas.addEventListener('mousemove', (event) => {
      if (this.mobileInteractionMode) {
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const mouseX = event.clientX - rect.left;
      const mouseY = event.clientY - rect.top;

      // Scale coordinates to match canvas logical size
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      this.mouseX = mouseX * scaleX;
      this.mouseY = mouseY * scaleY;

      // Update hover states for all objects
      this.updateHoverStates();
    });
  }

  private getTappedObject(): SpaceObjectOld | undefined {
    this.world.updateHoverStates(...this.getWorldPointerPosition());
    return this.world.findHoveredObject();
  }

  private getWorldPointerPosition(): [number, number] {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const worldScale = this.renderer.getWorldScale();
    const cssW = this.ctx.canvas.width / dpr;
    const cssH = this.ctx.canvas.height / dpr;
    const worldMouseX = (this.mouseX / dpr - cssW / 2) / worldScale + this.ship.getX();
    const worldMouseY = (this.mouseY / dpr - cssH / 2) / worldScale + this.ship.getY();

    return [worldMouseX, worldMouseY];
  }

  private clearMobileInfoSelection(): void {
    this.selectedMobileObjectId = undefined;
    this.world.setHoveredObjectById(undefined);
  }

  private handleMobileInfoTap(
    canvas: HTMLCanvasElement,
    logicalX: number,
    logicalY: number,
    tappedObject?: SpaceObjectOld,
  ): void {
    if (!tappedObject) {
      this.clearMobileInfoSelection();
      this.handleEmptySpaceClick(canvas, logicalX, logicalY);
      return;
    }

    const tappedObjectId = tappedObject.getId();

    if (this.selectedMobileObjectId === tappedObjectId) {
      this.clearMobileInfoSelection();
      this.handleResolvedTap(canvas, logicalX, logicalY, tappedObject);
      return;
    }

    if (this.selectedMobileObjectId !== undefined) {
      this.clearMobileInfoSelection();
    }

    this.selectedMobileObjectId = tappedObjectId;
    this.world.setHoveredObjectById(tappedObjectId);
  }

  private handleResolvedTap(
    canvas: HTMLCanvasElement,
    logicalX: number,
    logicalY: number,
    hoveredObject?: SpaceObjectOld,
  ): void {

    if (hoveredObject) {
      const ship = this.world.getShip();
      const distance = calculateToroidalDistance(
        { x: ship.getX(), y: ship.getY() },
        { x: hoveredObject.getX(), y: hoveredObject.getY() },
        { width: this.world.getWidth(), height: this.world.getHeight() }
      );

      const { npcDisposition, contactId } = hoveredObject.getServerData();
      if (npcDisposition === 'friendly') {
        // Friendly contacts are never attacked: hail them in range, otherwise fly to them
        if (contactId && distance <= HAIL_RANGE) {
          this.onContactHailCallback?.(contactId);
        } else {
          void this.handleInterception(hoveredObject);
        }
      } else if (hoveredObject.getType() === 'player_ship' || hoveredObject.getType() === 'npc_ship') {
        if (this.attackClickMode && distance <= 100) {
          void this.handleAttack(hoveredObject);
        } else {
          void this.handleInterception(hoveredObject);
        }
      } else if (hoveredObject.getType() === 'starbase') {
        if (this.attackClickMode) {
          if (distance <= STARBASE_DOCK_RANGE) {
            this.onStarbaseEntryCallback?.(hoveredObject.getId());
          } else {
            void this.handleInterception(hoveredObject);
          }
        }
      } else if (distance <= 125) {
        void this.handleCollection(hoveredObject);
      } else {
        void this.handleInterception(hoveredObject);
      }

      return;
    }

    this.handleEmptySpaceClick(canvas, logicalX, logicalY);
  }

  private handleEmptySpaceClick(canvas: HTMLCanvasElement, logicalX: number, logicalY: number): void {
    // logicalX/Y are in physical pixels. Convert offset from center to world units.
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const worldScale = this.renderer.getWorldScale();
    const centerX = canvas.width / 2;  // physical pixels
    const centerY = canvas.height / 2; // physical pixels
    const dx = (logicalX - centerX) / (dpr * worldScale); // world units
    const dy = (logicalY - centerY) / (dpr * worldScale); // world units
    const angle = Math.atan2(dy, dx);
    const angleDegrees = (angle * 180 / Math.PI + 360) % 360;
    
    // Convert click coordinates to world coordinates
    const ship = this.world.getShip();
    const worldTargetX = ship.getX() + dx;
    const worldTargetY = ship.getY() + dy;
    
    void this.handleDirectionChange(angleDegrees, worldTargetX, worldTargetY);
  }

  /**
   * Sets course for a world position (e.g. a mission target) along the shortest path in the
   * wrapping world. A stopped ship is also given `speedIfStopped`, otherwise it would not move.
   */
  public async steerTowards(x: number, y: number, speedIfStopped?: number): Promise<void> {
    const ship = this.world.getShip();
    const from = { x: ship.getX(), y: ship.getY() };
    const bounds = { width: World.WIDTH, height: World.HEIGHT };
    const angleDegrees = toroidalHeadingDegrees(from, { x, y }, bounds);
    const distance = calculateToroidalDistance(from, { x, y }, bounds);
    const angleRad = (angleDegrees * Math.PI) / 180;
    const speed = ship.getSpeed() === 0 && speedIfStopped ? speedIfStopped : undefined;
    // The targeting line points at the nearest copy of the target, also across a world edge
    await this.handleDirectionChange(
      angleDegrees,
      from.x + Math.cos(angleRad) * distance,
      from.y + Math.sin(angleRad) * distance,
      speed,
    );
  }

  // Handle direction change when clicking on empty space (or steering towards a target)
  private async handleDirectionChange(angleDegrees: number, targetX?: number, targetY?: number, speed?: number): Promise<void> {
    try {
      // Create targeting line if target coordinates are provided
      if (targetX !== undefined && targetY !== undefined) {
        this.createTargetingLine(targetX, targetY);
      }
      
      // Apply immediate local update for visual feedback
      this.setLocalShipAngle(angleDegrees);
      
      // Then update via API
      const navigationResult = speed === undefined
        ? await setShipDirection(angleDegrees)
        : await navigateShip({ angle: angleDegrees, speed });
      console.log('Ship direction updated via API:', angleDegrees);

      // Trigger world data refresh to get authoritative server state
      if (this.refetchWorldData) {
        this.refetchWorldData();
      }

      // Trigger navigation callback to update input fields
      if (this.onNavigationCallback) {
        this.onNavigationCallback({ angle: navigationResult.angle, speed: navigationResult.speed });
      }
    } catch (error) {
      console.error('Failed to update ship direction:', error);
      // Local update already applied above for immediate feedback
    }
  }

  // Handle interception when clicking on an object
  private async handleInterception(targetObject: SpaceObjectOld): Promise<void> {
    try {
      // Get current ship stats including max speed from server
      const shipStats = await getShipStats();
      
      if ('error' in shipStats) {
        console.error('Failed to get ship stats:', shipStats.error);
        return;
      }

      // Calculate interception angle using max speed for optimal interception
      // When afterburner is active, use the boosted speed for better intercept trajectory
      const effectiveMaxSpeed =
        shipStats.afterburner?.isActive && shipStats.afterburner.boostedSpeed > 0
          ? shipStats.afterburner.boostedSpeed
          : shipStats.maxSpeed;

      const ship = this.world.getShip();
      const interceptResult = InterceptCalculator.calculateInterceptAngle(ship, targetObject, World.WIDTH, effectiveMaxSpeed);
      
      if (!isNaN(interceptResult.angle)) {
        // Create interception lines for visualization using global coordinates
        this.createInterceptionLines(interceptResult.globalCoordinates, interceptResult.timeToIntercept);
        
        // Then update via API with effective max speed
        const navigationResult = await interceptTarget(interceptResult.angle, effectiveMaxSpeed);
        console.log('Ship interception updated via API with angle: ', interceptResult.angle, " and max speed: ", effectiveMaxSpeed);

        // Trigger world data refresh to get authoritative server state
        if (this.refetchWorldData) {
          this.refetchWorldData();
        }

        // Trigger navigation callback to update input fields
        if (this.onNavigationCallback) {
          this.onNavigationCallback({ angle: navigationResult.angle, speed: navigationResult.speed });
        }
      } else {
        console.warn('Could not calculate valid interception angle');
      }
    } catch (error) {
      console.error('Failed to handle interception:', error);
    }
  }

  // Handle collection when clicking on a nearby object
  private async handleCollection(targetObject: SpaceObjectOld): Promise<void> {
    try {
      const objectId = targetObject.getId();
      const objectType = targetObject.getType();
      
      console.log(`Attempting to collect ${objectType} with ID ${objectId}`);
      console.log(`Object ID type: ${typeof objectId}, value: ${objectId}`);
      
      if (typeof objectId !== 'number' || isNaN(objectId)) {
        console.error(`❌ Invalid object ID: ${objectId} (type: ${typeof objectId})`);
        return;
      }
      
      const result = await collectionService.collectObject(objectId);
      
      console.log(`Collection API response:`, result);
      
      if (result.success) {
        if (result.ironReward && result.ironReward > 0) {
          console.log(`Successfully collected ${result.objectType}! Received ${result.ironReward} iron (Total: ${result.totalIron}). Distance: ${result.distance} units`);
        } else {
          console.log(`Successfully collected ${result.objectType}! No iron reward. Distance: ${result.distance} units`);
        }

        this.onHarvestCallback?.({ success: true, ironReward: result.ironReward, objectType: result.objectType });

        // Trigger world data refresh to get updated state from server
        if (this.refetchWorldData) {
          console.log(`🔄 Triggering world data refresh...`);
          this.refetchWorldData();
        } else {
          console.log(`⚠️ No refetch function available`);
        }
      } else {
        console.error('Failed to collect object:', result.error);
        this.onHarvestCallback?.({ success: false, error: result.error });
      }
    } catch (error) {
      console.error('Failed to handle collection:', error);
    }
  }

  private async handleAttack(targetObject: SpaceObjectOld): Promise<void> {
    try {
      const userId = targetObject.getUserId();
      const objectType = targetObject.getType();
      
      console.log(`⚔️ Attempting to attack ${objectType} with user ID ${userId}`);
      
      if (typeof userId !== 'number' || isNaN(userId)) {
        console.error(`❌ Invalid user ID: ${userId} (type: ${typeof userId})`);
        return;
      }

      // Frontend level-range check: only allow attacks within ±3 levels (skip for NPCs)
      const targetLevel = targetObject.getLevel();
      const isNpc = objectType === 'npc_ship';
      if (!isNpc) {
        if (targetLevel === undefined) {
          console.warn(`⚔️ Target ship has no level data (userId ${userId}); skipping level check`);
        } else if (!isAttackAllowed(this.playerLevel, targetLevel)) {
          console.log(`⚔️ Attack blocked: level difference too large (player ${this.playerLevel} vs target ${targetLevel})`);
          this.onAttackFailedCallback?.(this.canvasStrings.levelTooFarToAttack);
          return;
        }
      }
      
      const { attackPlayer } = await import('../services/attackService');
      const result = await attackPlayer(userId);
      
      console.log(`⚔️ Attack API response:`, result);
      
      if (result.success && result.battle) {
        console.log(`⚔️ Battle initiated! Battle ID: ${result.battle.id}`);
        console.log(`⚔️ Attacker: ${result.battle.attackerId} vs Attackee: ${result.battle.attackeeId}`);
        
        // Trigger world data refresh to get updated state from server
        if (this.refetchWorldData) {
          console.log(`🔄 Triggering world data refresh...`);
          this.refetchWorldData();
        } else {
          console.log(`⚠️ No refetch function available`);
        }
        
        // Redirect to home page after successful attack
        if (this.onAttackSuccessCallback) {
          try {
            console.log(`🏠 Redirecting to home page...`);
            this.onAttackSuccessCallback();
          } catch (error) {
            console.error('⚠️ Failed to execute attack success callback:', error);
          }
        }
      } else {
        console.error('⚔️ Failed to initiate battle:', result.error);
        this.onAttackFailedCallback?.(result.error ?? 'Attack failed');
      }
    } catch (error) {
      console.error('⚔️ Failed to handle attack:', error);
    }
  }
  
  // Update hover states based on current mouse position
  private updateHoverStates(): void {
    if (this.mobileInteractionMode) {
      return;
    }

    // Convert physical-pixel mouse coords to world coordinates.
    // this.mouseX/Y are stored in physical pixels (canvas.width / rect.width = dpr).
    this.world.updateHoverStates(...this.getWorldPointerPosition());
  }

  /**
   * Update the game world with server data
   */
  /**
   * New world snapshot from the server. It is shown immediately and then projected forward in
   * every animation frame (see gameLoop), so objects move smoothly between server updates without
   * re-rendering React.
   */
  public updateWorldData(worldData: WorldData, playerShipId?: number): void {
    this.serverWorld = { data: worldData, playerShipId };
    this.applyWorldData(worldData, playerShipId);
  }

  /**
   * Turns the own ship locally until the server confirms the new course: the snapshot is rebased
   * to "now" (current projected positions) with the new heading, so the per-frame projection
   * continues from here instead of snapping back to the old course.
   */
  private setLocalShipAngle(angleDegrees: number): void {
    this.world.setShipAngle(angleDegrees);
    if (!this.serverWorld) return;

    const { playerShipId } = this.serverWorld;
    const rebased = projectWorldData(this.serverWorld.data, Date.now(), getTimeMultiplier());
    this.serverWorld = {
      playerShipId,
      data: {
        ...rebased,
        spaceObjects: rebased.spaceObjects.map(obj => (obj.id === playerShipId ? { ...obj, angle: angleDegrees } : obj)),
      },
    };
  }

  private applyWorldData(worldData: WorldData, playerShipId?: number): void {
    this.world.updateFromServerData(worldData, playerShipId);
    // Update the local player ship reference
    this.ship = this.world.getShip();

    if (this.mobileInteractionMode && this.mobileInfoMode && this.selectedMobileObjectId !== undefined) {
      const selectedObject = this.world.setHoveredObjectById(this.selectedMobileObjectId);
      if (!selectedObject) {
        this.selectedMobileObjectId = undefined;
      }
      return;
    }

    if (this.mobileInteractionMode) {
      this.world.setHoveredObjectById(undefined);
    }
  }

  /**
   * Set the function to refresh world data from server
   */
  public setRefetchFunction(refetch: () => void): void {
    this.refetchWorldData = refetch;
  }

  /**
   * Set a callback function to trigger when navigation happens
   */
  public setNavigationCallback(callback: (navigation?: Pick<NavigateResponse, 'angle' | 'speed'>) => void): void {
    this.onNavigationCallback = callback;
  }

  /**
   * Set teleport click mode - when enabled, next canvas click triggers teleport
   */
  public setTeleportClickMode(enabled: boolean): void {
    this.teleportClickMode = enabled;
  }

  /**
   * Set attack click mode - when enabled, clicking an enemy ship triggers attack
   */
  public setAttackClickMode(enabled: boolean): void {
    this.attackClickMode = enabled;
  }

  public setMobileInteractionMode(enabled: boolean): void {
    this.mobileInteractionMode = enabled;

    if (!enabled) {
      this.mobileInfoMode = false;
      this.clearMobileInfoSelection();
    }
  }

  public setMobileInfoMode(enabled: boolean): void {
    this.mobileInfoMode = enabled;

    if (!enabled) {
      this.clearMobileInfoSelection();
    }
  }

  /**
   * Set the current player's level (used for level-based name coloring and attack range checks)
   */
  public setPlayerLevel(level: number): void {
    this.playerLevel = level;
  }

  /**
   * Set a callback to be called when canvas is clicked in teleport mode
   */
  public setTeleportClickCallback(callback: ((x: number, y: number) => void) | null): void {
    this.onTeleportClickCallback = callback;
  }

  /**
   * Set a callback function to trigger when attack succeeds
   */
  public setAttackSuccessCallback(callback: () => void): void {
    this.onAttackSuccessCallback = callback;
  }

  /**
   * Set a callback function to trigger when attack fails
   */
  public setAttackFailedCallback(callback: (error: string) => void): void {
    this.onAttackFailedCallback = callback;
  }

  /**
   * Set a callback function to trigger after a harvest attempt (success or failure)
   */
  public setHarvestCallback(callback: (result: { success: boolean; ironReward?: number; objectType?: string; error?: string }) => void): void {
    this.onHarvestCallback = callback;
  }

  /**
   * Set a callback function to trigger when player docks at a starbase
   */
  public setStarbaseEntryCallback(fn: (starbaseId: number) => void): void {
    this.onStarbaseEntryCallback = fn;
  }

  /** Called when the player taps a friendly contact ship within hail range. */
  public setContactHailCallback(fn: (contactId: ContactId) => void): void {
    this.onContactHailCallback = fn;
  }

  /**
   * Update translated canvas strings for the tooltip renderer.
   * Call this from a React component whenever the locale changes.
   */
  public updateCanvasStrings(strings: CanvasStrings): void {
    this.canvasStrings = strings;
    this.renderer.updateCanvasStrings(strings);
  }

  /**
   * Notify the renderer whether the player's afterburner is currently active.
   * Call this whenever the afterburner status changes.
   */
  public setAfterburnerActive(isActive: boolean): void {
    this.renderer.setAfterburnerActive(isActive);
  }

  /**
   * Set the zoom level (>1 zooms out, showing more world; <1 zooms in).
   */
  public setZoom(zoom: number): void {
    this.renderer.setZoom(zoom);
  }

  /**
   * Inform the renderer how many CSS pixels at the bottom are covered by UI.
   * The radar renderer will keep coordinates above this area.
   */
  public setSafeAreaBottom(cssPixels: number): void {
    this.renderer.setSafeAreaBottom(cssPixels);
  }

  /**
   * Get the current debug drawings state
   */
  public getDebugDrawingsEnabled(): boolean {
    return debugState.debugDrawingsEnabled;
  }

  /**
   * Set the debug drawings state
   */
  public setDebugDrawingsEnabled(enabled: boolean): void {
    debugState.setDebugDrawingsEnabled(enabled);
  }

  public start(): void {
    if (!this.running) {
      this.running = true;
      this.frameId = requestAnimationFrame(this.loop);
    }
  }

  public stop(): void {
    this.running = false;
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    this.clearTargetingLine(); // Clean up targeting line when game stops
  }

  private gameLoop(): void {
    if (!this.running) return;
    
    // Don't render if we don't have any space objects yet (waiting for server data)
    if (this.world.getSpaceObjects().length === 0) {
      this.frameId = requestAnimationFrame(this.loop);
      return;
    }
    
    // Advance moving objects from the last server snapshot to "now"
    if (this.serverWorld) {
      const projected = projectWorldData(this.serverWorld.data, Date.now(), getTimeMultiplier());
      this.applyWorldData(projected, this.serverWorld.playerShipId);
    }

    // Update hover states
    this.updateHoverStates();
    
    // Render the game - adaptively call the appropriate method
    try {
      // Try the most likely method names
      if (typeof this.renderer.drawWorld === 'function') {
        this.renderer.drawWorld(this.ship, this.getTargetingLine(), this.playerLevel);
        
        // Draw interception lines on top of the rendered world
        this.drawInterceptionLines();
      } else if ('render' in this.renderer && typeof this.renderer.render === 'function') {
        (this.renderer as { render: () => void }).render();
        
        // Draw interception lines on top of the rendered world
        this.drawInterceptionLines();
      } else {
        console.warn('No recognized rendering method found on GameRenderer');
      }
    } catch (error) {
      console.error('Error during rendering:', error);
    }
    
    // // Draw interception point if applicable
    // this.drawInterceptionPoint(this.ctx);
    
    // Continue the loop
    this.frameId = requestAnimationFrame(this.loop);
  }

  // Targeting line management methods
  private createTargetingLine(targetX: number, targetY: number): void {
    const ship = this.world.getShip();
    this.targetingLine = {
      startX: ship.getX(),
      startY: ship.getY(),
      targetX,
      targetY,
      createdAt: Date.now(),
      duration: 4000 // 4 seconds
    };
  }

  private updateTargetingLine(): void {
    if (!this.targetingLine) return;
    
    const elapsed = Date.now() - this.targetingLine.createdAt;
    if (elapsed >= this.targetingLine.duration) {
      this.targetingLine = null;
    }
  }

  private clearTargetingLine(): void {
    this.targetingLine = null;
  }

  public getTargetingLine(): TargetingLine | null {
    this.updateTargetingLine(); // Clean up expired lines
    return this.targetingLine;
  }

  // Interception line management methods
  private createInterceptionLines(globalCoords: { shipX: number; shipY: number; targetX: number; targetY: number; interceptX: number; interceptY: number }, timeToIntercept: number): void {
    this.interceptionLines = {
      shipToInterceptX: globalCoords.shipX,
      shipToInterceptY: globalCoords.shipY,
      targetToInterceptX: globalCoords.targetX,
      targetToInterceptY: globalCoords.targetY,
      interceptX: globalCoords.interceptX,
      interceptY: globalCoords.interceptY,
      timeToIntercept: timeToIntercept,
      originalTimeToIntercept: timeToIntercept,
      createdAt: Date.now(),
      duration: 4000 // 4 seconds
    };
  }

  private updateInterceptionLines(): void {
    if (!this.interceptionLines) return;
    
    const elapsed = Date.now() - this.interceptionLines.createdAt;
    
    // Update the time-to-intercept by subtracting elapsed time
    const elapsedSeconds = elapsed / 1000;
    this.interceptionLines.timeToIntercept = Math.max(0, this.interceptionLines.originalTimeToIntercept - elapsedSeconds);
    
    // Clear lines if duration has expired
    if (elapsed >= this.interceptionLines.duration) {
      this.interceptionLines = null;
    }
  }

  private clearInterceptionLines(): void {
    this.interceptionLines = null;
  }

  public getInterceptionLines(): InterceptionLines | null {
    this.updateInterceptionLines(); // Clean up expired lines
    return this.interceptionLines;
  }

  // Draw interception lines if present
  private drawInterceptionLines(): void {
    const interceptionLines = this.getInterceptionLines();
    if (interceptionLines) {
      const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
      const worldScale = this.renderer.getWorldScale();
      const cssW = this.ctx.canvas.width / dpr;
      const cssH = this.ctx.canvas.height / dpr;
      const centerX = (cssW / 2) / worldScale;
      const centerY = (cssH / 2) / worldScale;
      const ship = this.world.getShip();

      this.ctx.save();
      this.ctx.scale(dpr * worldScale, dpr * worldScale);
      this.interceptionRenderer.drawInterceptionLines(
        interceptionLines,
        centerX,
        centerY,
        ship.getX(),
        ship.getY()
      );
      this.ctx.restore();
    }
  }
}

export function initGame(canvas: HTMLCanvasElement): Game {
  const game = new Game(canvas);
  game.start();
  return game;
}
