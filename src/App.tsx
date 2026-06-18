/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import ClassSelection from './components/ClassSelection';
import HUD from './components/HUD';
import { initGame, destroyGame } from './gameEngine';
import { Soldier, Objective, KillFeedEntry, SoldierClass, Team } from './types';
import { Volume2, VolumeX, Swords, Award } from 'lucide-react';

interface GameHUDData {
  player: Soldier;
  soldiers: Soldier[];
  objectives: Objective[];
  killFeed: KillFeedEntry[];
  isAds?: boolean;
  fps?: number;
}

export default function App() {
  const [gameState, setGameState] = useState<'selection' | 'playing' | 'gameover'>('selection');
  const [playerClass, setPlayerClass] = useState<SoldierClass>('Assault');
  const [weather, setWeather] = useState<'rainy_mist' | 'mud_storm' | 'clear_sunset'>('rainy_mist');
  const [spawnLocation, setSpawnLocation] = useState<string>('western_trench');
  
  // HUD update states
  const [hudData, setHudData] = useState<GameHUDData | null>(null);
  
  const canvasContainerRef = useRef<HTMLDivElement>(null);
  const gameSessionRef = useRef<any>(null);
  
  // Sound settings
  const [soundEnabled, setSoundEnabled] = useState(true);
  
  // Reference look angles for touch controllers
  const lookAngleX = useRef(0);
  const lookAngleY = useRef(0);
 
  // Trigger Three.js game initialization
  useEffect(() => {
    if (gameState === 'playing' && canvasContainerRef.current) {
      // Begin game
      const session = initGame(
        canvasContainerRef.current,
        playerClass,
        weather,
        spawnLocation,
        (updatedData: GameHUDData) => {
          setHudData(updatedData);
          
          // Check for Game Over conditions (Tickets reach 0)
          const isPlayerDead = updatedData.player.isDead;
        }
      );
      
      gameSessionRef.current = session;
 
      return () => {
        if (gameSessionRef.current) {
          gameSessionRef.current.destroy();
          gameSessionRef.current = null;
        }
      };
    }
  }, [gameState, playerClass, weather, spawnLocation]);
 
  const handleStartGame = (setup: {
    className: SoldierClass;
    weather: 'rainy_mist' | 'mud_storm' | 'clear_sunset';
    spawnLocation: string;
  }) => {
    setPlayerClass(setup.className);
    setWeather(setup.weather);
    setSpawnLocation(setup.spawnLocation);
    setGameState('playing');
  };

  const handleExitGame = () => {
    if (gameSessionRef.current) {
      gameSessionRef.current.destroy();
      gameSessionRef.current = null;
    }
    destroyGame();
    setHudData(null);
    setGameState('selection');
  };

  // Continuous loop look/movement stream back to parent engine from HUD mobile touches
  const handleMobileJoystickWalk = (angle: number, strength: number) => {
    if (gameSessionRef.current && gameSessionRef.current.triggerDeviceJoystickWalk) {
      gameSessionRef.current.triggerDeviceJoystickWalk(angle, strength);
    }
  };

  const handleMobileLookAround = (deltaX: number, deltaY: number) => {
    if (gameSessionRef.current && gameSessionRef.current.triggerContinuousAim) {
      gameSessionRef.current.triggerContinuousAim(deltaX, deltaY);
    }
  };

  return (
    <div className="relative w-full h-screen bg-[#111111] overflow-hidden select-none select-none">
      {gameState === 'selection' && (
        <ClassSelection onStartGame={handleStartGame} />
      )}

      {gameState === 'playing' && (
        <div className="relative w-full h-full">
          {/* Main 3D Canvas stage element */}
          <div 
            ref={canvasContainerRef} 
            className="w-full h-full cursor-crosshair relative z-10"
            id="canvas_stage_holder"
          />

          {/* Core HUD HUD Component overlay */}
          {hudData && (
            <HUD
              player={hudData.player}
              soldiers={hudData.soldiers}
              objectives={hudData.objectives}
              killFeed={hudData.killFeed}
              weather={weather}
              isAds={hudData.isAds ?? false}
              fps={hudData.fps ?? 60}
              onExitGame={handleExitGame}
              onMobileJoystickMove={handleMobileJoystickWalk}
              onMobileLookMove={handleMobileLookAround}
            />
          )}

          {/* Click to Lock Mouse Camera Informer overlay (shows when pointer isn't locked) */}
          <div className="absolute top-4 left-1/2 transform -translate-x-1/2 bg-black/80 px-4 py-2 border border-amber-900/20 rounded z-25 text-xs text-amber-200 uppercase tracking-wider font-mono pointer-events-none text-center">
            🔒 CLICK SCREEN TO ACCEL LOCK CAMERA • ESC TO DISENGAGE
          </div>
        </div>
      )}
    </div>
  );
}
