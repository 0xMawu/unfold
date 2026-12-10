import { useId } from "react";
import { cn } from "@/lib/utils";

export function HouseIllustration({ className, walking = false, labels = true }: { className?: string; walking?: boolean; labels?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const floorTop = `floorTop${uid}`;
  const wallFace = `wallFace${uid}`;
  const softShadow = `softShadow${uid}`;
  return (
    <svg viewBox="0 0 900 620" className={cn("h-full w-full", className)} role="img" aria-label="Isometric architectural house model with furnished rooms">
      <defs>
        <linearGradient id={floorTop} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="var(--card)" />
          <stop offset="1" stopColor="var(--sand)" />
        </linearGradient>
        <linearGradient id={wallFace} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="var(--card)" />
          <stop offset="1" stopColor="var(--secondary)" />
        </linearGradient>
        <filter id={softShadow} x="-30%" y="-30%" width="160%" height="180%">
          <feDropShadow dx="0" dy="18" stdDeviation="18" floodColor="var(--foreground)" floodOpacity=".12" />
        </filter>
      </defs>
      <ellipse cx="462" cy="508" rx="292" ry="58" className="fill-foreground/5" />
      <g className={walking ? "animate-drift" : undefined} filter={`url(#${softShadow})`}>
        <path d="M141 397 471 212 770 366 439 558 141 397Z" fill={`url(#${floorTop})`} className="stroke-foreground/15" strokeWidth="2" />
        <path d="m141 397 298 161 331-192v19L439 579 141 416v-19Z" className="fill-sand stroke-foreground/15" strokeWidth="1.5" />
        <path d="m203 384 234-127 50 28-235 128-49-29Z" className="fill-room-living" />
        <path d="m262 421 234-128 63 36-234 128-63-36Z" className="fill-room-living" />
        <path d="m487 257 80-44 158 94-80 45-158-95Z" className="fill-room-bedroom" />
        <path d="m325 457 234-128 64 36-234 129-64-37Z" className="fill-room-kitchen" />
        <path d="m559 329 80-45 78 46-80 45-78-46Z" className="fill-room-bath" />
        <path d="m203 384 234-127 80-44 208 120-86 48-80 46-234-6-122-37Z" fill="none" className="stroke-foreground/20" strokeWidth="3" />
        <path d="M171 359 437 211v-98L171 261v98Z" fill={`url(#${wallFace})`} className="stroke-foreground/25" strokeWidth="2" />
        <path d="m437 211 284 165v-99L437 113v98Z" className="fill-secondary stroke-foreground/25" strokeWidth="2" />
        <path d="m171 261 266-148 284 164" fill="none" className="stroke-card" strokeWidth="8" strokeLinecap="round" />
        <path d="M437 211v-98m0 98 126 73v-99" fill="none" className="stroke-foreground/20" strokeWidth="2" />
        <path d="m224 291 70-40v64l-70 40v-64Z" className="fill-window/30 stroke-window" strokeWidth="4" />
        <path d="m259 271 0 64m-35-12 70-40" fill="none" className="stroke-window" strokeWidth="2" />
        <path d="m502 233 62 36v57l-62-36v-57Z" className="fill-window/30 stroke-window" strokeWidth="4" />
        <path d="m533 251v57m-31-46 62 36" fill="none" className="stroke-window" strokeWidth="2" />
        <path d="m604 292 54 31v58l-54-31v-58Z" className="fill-window/30 stroke-window" strokeWidth="4" />
        <path d="m632 310v55" className="stroke-window" strokeWidth="2" />
        <path d="M339 248v89l53 30v-89l-53-30Z" className="fill-primary-soft stroke-door" strokeWidth="3" />
        <path d="m347 261 37 21v62" fill="none" className="stroke-door" strokeWidth="2" />
        <path d="M394 365v-97l80 45v97l-80-45Z" className="fill-card/80 stroke-foreground/25" strokeWidth="2" />
        <path d="M394 268v-82l80 45v82l-80-45Z" className="fill-secondary stroke-foreground/25" strokeWidth="2" />
        <path d="m417 267 33 19v52l-33-19v-52Z" className="fill-window/30 stroke-window" strokeWidth="3" />
        <path d="m557 327 79 45v-98l-79-45v98Z" className="fill-card/85 stroke-foreground/20" strokeWidth="2" />
        <path d="m579 294 35 20v43l-35-20v-43Z" className="fill-window/30 stroke-window" strokeWidth="3" />
        <path d="m209 392 58 33 38-22-58-33-38 22Z" className="fill-sand stroke-foreground/20" strokeWidth="2" />
        <path d="m209 392v19l58 33 38-22v-19l-38 22-58-33Z" className="fill-sage stroke-foreground/20" strokeWidth="2" />
        <path d="m218 375 49 28 30-17-49-28-30 17Z" className="fill-sage-soft stroke-foreground/20" strokeWidth="2" />
        <path d="m218 375v17l49 28 30-17v-17l-30 17-49-28Z" className="fill-sage stroke-foreground/20" strokeWidth="2" />
        <path d="m272 444 57 32 38-22-57-32-38 22Z" className="fill-card stroke-foreground/20" strokeWidth="2" />
        <path d="m272 444v7l57 32 38-22v-7l-38 22-57-32Z" className="fill-sand stroke-foreground/20" strokeWidth="2" />
        <ellipse cx="312" cy="420" rx="10" ry="5" className="fill-sage" />
        <path d="m477 274 59 34 42-24-59-34-42 24Z" className="fill-card stroke-foreground/20" strokeWidth="2" />
        <path d="m477 274v28l59 34 42-24v-28l-42 24-59-34Z" className="fill-room-bedroom stroke-foreground/20" strokeWidth="2" />
        <path d="m486 271 25 14 20-12-25-14-20 12Z" className="fill-card stroke-foreground/10" />
        <path d="m521 292 25 14 20-12-25-14-20 12Z" className="fill-card stroke-foreground/10" />
        <path d="m413 427 70 40 46-26-70-40-46 26Z" className="finish-oak stroke-foreground/20" strokeWidth="2" />
        <path d="m413 427v18l70 40 46-26v-18l-46 26-70-40Z" className="fill-sand stroke-foreground/20" strokeWidth="2" />
        <path d="m433 421 50 28 27-15-50-28-27 15Z" className="fill-card/60" />
        <path d="m626 347 43 25 24-14-43-25-24 14Z" className="fill-card stroke-foreground/20" strokeWidth="2" />
        <path d="m626 347v22l43 25 24-14v-22l-24 14-43-25Z" className="fill-card stroke-foreground/20" strokeWidth="2" />
        <path d="m167 400 5-63m0 0c-23-10-23-34-4-37 3-25 36-23 39-2 24 3 25 32 2 39l-22 7" className="fill-sage stroke-success" strokeWidth="3" strokeLinecap="round" />
        <path d="m164 399 28 16 21-12-28-16-21 12Z" className="fill-primary-soft stroke-foreground/20" strokeWidth="2" />
        <path d="m164 399v17l28 16 21-12v-17l-21 12-28-16Z" className="fill-sand stroke-foreground/20" strokeWidth="2" />
      </g>
      {labels && (
        <g className="font-sans text-[12px] font-medium">
          <path d="m290 333-38-45h-66" fill="none" className="stroke-muted-foreground/50" strokeWidth="1" />
          <circle cx="290" cy="333" r="3" className="fill-primary" />
          <rect x="103" y="269" width="103" height="31" rx="15.5" className="fill-card/90 stroke-border" />
          <text x="154.5" y="289" textAnchor="middle" className="fill-foreground">Living room</text>
          <path d="m610 285 36-61h65" fill="none" className="stroke-muted-foreground/50" strokeWidth="1" />
          <circle cx="610" cy="285" r="3" className="fill-primary" />
          <rect x="638" y="205" width="118" height="31" rx="15.5" className="fill-card/90 stroke-border" />
          <text x="697" y="225" textAnchor="middle" className="fill-foreground">Main bedroom</text>
        </g>
      )}
    </svg>
  );
}

export function FloorPlanDrawing({ className, detected = false }: { className?: string; detected?: boolean }) {
  return (
    <svg viewBox="0 0 640 450" className={cn("h-full w-full", className)} role="img" aria-label={detected ? "Detected floor plan with walls, doors and windows" : "Two-dimensional architectural floor plan"}>
      <g fill="none" strokeLinecap="square" strokeLinejoin="miter">
        <path d="M92 66h452v310H92zM92 235h174M319 66v138h225M319 204v172M421 204v98h123M421 266h-68" className={detected ? "stroke-wall" : "stroke-foreground/65 plan-draw"} strokeWidth={detected ? 10 : 3} />
        <path d="M173 66v34m66-34v34M92 144h34m-34 67h34m284-145v-34m71 34V32M544 144h-34m34 112h-34M207 376v-34m65 34v-34M319 292h-34m34 50h-34M421 250h-28" className={detected ? "stroke-window" : "stroke-window/70 plan-draw"} strokeWidth={detected ? 11 : 4} />
        <path d="M266 235h53m-53 0a53 53 0 0 1 53-53M319 147v57m0-57a57 57 0 0 1 57 57M421 302v-36m0 36a36 36 0 0 0 36-36M183 376v-54m0 54a54 54 0 0 1 54-54" className={detected ? "stroke-door" : "stroke-door/70 plan-draw"} strokeWidth={detected ? 5 : 2.5} />
        <path d="M105 221h145v-142H105zM334 81h194v106H334zM105 250h198v110H105zM335 220h70v140h-70zM438 218h90v38h-90zM438 281h90v79h-90z" className={detected ? "fill-muted/40 stroke-none" : "stroke-foreground/15"} strokeWidth="1" strokeDasharray="4 5" />
        {!detected && (
          <g className="stroke-muted-foreground/50" strokeWidth="1">
            <path d="M92 42h452M92 37v10m452-10v10M67 66v310M62 66h10M62 376h10" />
            <path d="m108 39-8 3 8 3m416-6 8 3-8 3M64 82l3-8 3 8m-6 278 3 8 3-8" />
          </g>
        )}
      </g>
      {!detected && (
        <g className="fill-muted-foreground font-mono text-[10px]">
          <text x="320" y="28" textAnchor="middle">12 400</text><text x="48" y="225" textAnchor="middle" transform="rotate(-90 48 225)">8 600</text>
          <text x="175" y="158" textAnchor="middle">LIVING</text><text x="420" y="140" textAnchor="middle">BEDROOM</text><text x="205" y="315" textAnchor="middle">KITCHEN</text>
        </g>
      )}
    </svg>
  );
}
