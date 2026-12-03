import { Player } from '@remotion/player';
import { PARTNER_FLOW_DURATION, PARTNER_FLOW_FPS, PartnerFlowVideo } from './PartnerFlowVideo';

export default function PartnerFlowPlayer() {
  return (
    <Player
      component={PartnerFlowVideo}
      durationInFrames={PARTNER_FLOW_DURATION}
      fps={PARTNER_FLOW_FPS}
      compositionWidth={960}
      compositionHeight={540}
      controls
      loop
      autoPlay
      clickToPlay
      doubleClickToFullscreen
      spaceKeyToPlayOrPause
      acknowledgeRemotionLicense
      style={{ width: '100%', aspectRatio: '16 / 9', borderRadius: 28, overflow: 'hidden', background: '#FFF8EF' }}
    />
  );
}
