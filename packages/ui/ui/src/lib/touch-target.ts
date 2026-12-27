/** The control keeps its size and answers in at least 44 px by 44 px around it where a finger is the pointer. */
export const TOUCH_TARGET_CLASS =
  "relative pointer-coarse:after:absolute pointer-coarse:after:inset-[min(0px,calc((100%-44px)/2))] pointer-coarse:after:content-['']";
