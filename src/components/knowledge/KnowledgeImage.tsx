import React, { useEffect, useMemo, useState } from "react"
import { getDriveImageCandidates } from "@/lib/driveImageUrl"

export interface KnowledgeImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  src?: string
  fallbackSrc?: string
  size?: string
}

export function KnowledgeImage({
  src,
  fallbackSrc,
  size = "w1600",
  onError,
  ...rest
}: KnowledgeImageProps) {
  const candidates = useMemo(
    () => getDriveImageCandidates(src || "", size, fallbackSrc),
    [src, size, fallbackSrc],
  )
  const [candidateIndex, setCandidateIndex] = useState(0)
  const [exhausted, setExhausted] = useState(false)

  useEffect(() => {
    setCandidateIndex(0)
    setExhausted(false)
  }, [src, fallbackSrc])

  const activeSrc = candidates[candidateIndex]
  if (!activeSrc || exhausted) return null

  return (
    <img
      {...rest}
      src={activeSrc}
      referrerPolicy="no-referrer"
      onError={(e) => {
        if (candidateIndex + 1 < candidates.length) {
          setCandidateIndex((idx) => idx + 1)
          return
        }
        setExhausted(true)
        onError?.(e)
      }}
    />
  )
}
