import Phaser from "phaser";
import { tensionLevel } from "./tension.js";

export class ClimbScene extends Phaser.Scene {
  private ledge = 0;
  private best = 0;
  private reduceMotion = false;

  constructor() {
    super("climb");
  }

  create() {
    this.cameras.main.setBackgroundColor("#1B2A4A");
    for (let ledge = 1; ledge <= 15; ledge += 1) {
      const y = 680 - ledge * 40;
      this.add.rectangle(180, y, 120, 8, 0x7fd8f5);
      this.add.text(250, y - 8, String(ledge), { color: "#F5FAFF", fontSize: "14px" });
    }
    this.add.text(24, 24, "Lofi", { color: "#F5FAFF", fontSize: "20px" });
  }

  showLedge(ledge: number, best: number) {
    this.ledge = ledge;
    this.best = best;
    const level = tensionLevel(ledge);
    if (!this.reduceMotion && level > 0) this.cameras.main.shake(120, level === 2 ? 0.008 : 0.003);
  }

  setReduceMotion(on: boolean) {
    this.reduceMotion = on;
  }
}
