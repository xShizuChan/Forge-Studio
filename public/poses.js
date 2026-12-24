// Forge Studio: pose tools. The pose library (each pose as Danbooru tags for Anima / Illustrious and as a sentence for
// Krea 2 and other natural-language models), "copy a pose from a picture" (ControlNet OpenPose on SDXL; img2img or a
// two-step Illustrious → redraw route for Anima and Krea 2), and a small OpenPose skeleton editor.
// A module loaded after app.js and extensions.js (uses $, toast, writeForm, cnSetImage…). The helpers at the top touch
// no DOM, so test.mjs can import them.

// ---------- built-in poses: [category, name, tags, sentence] ----------
export const POSE_CATS = ['Standing', 'Sitting', 'Lying', 'Action', 'Cute / idol', 'Hands & gestures', 'Camera & framing', 'Everyday', 'Two people', 'Spicy'];
export const ADULT_CAT = 'Spicy'; // the suggestive ones, last
const P = (cat, list) => list.map(([name, tags, text]) => ({ cat, name, tags, text }));
export const BUILTIN_POSES = [
  ...P('Standing', [
    ['Hand on hip', 'standing, hand on own hip, contrapposto, smile', 'she stands with one hand on her hip and her weight on one leg, smiling'],
    ['Arms crossed', 'standing, crossed arms, confident, smirk', 'she stands with her arms crossed, looking confident with a slight smirk'],
    ['Glance over the shoulder', 'looking back, from behind, over shoulder, hand on own hip, smile', 'she stands turned three-quarters away, glancing back over her shoulder with a soft smile, one hand on her hip'],
    ['Leaning forward', 'leaning forward, hands on own knees, smile, looking at viewer', 'she leans forward toward the camera with her hands on her knees, smiling cheekily'],
    ['Hands behind back', 'standing, arms behind back, leaning forward, smile', 'she stands with her hands clasped behind her back, leaning forward slightly'],
    ['Against a wall', 'against wall, leaning back, hands in pockets', 'she leans back against a wall with her hands in her pockets'],
    ['On one leg', 'standing on one leg, leg up, smile', 'she balances on one leg with the other knee raised, smiling'],
    ['Stretching', 'arms up, stretching, closed eyes', 'she stretches both arms high above her head with her eyes closed'],
    ['Hand in hair', 'hand in own hair, head tilt, light smile', 'she runs one hand through her hair, tilting her head with a light smile'],
  ]),
  ...P('Sitting', [
    ['On a stool, legs crossed', 'sitting, stool, crossed legs, leaning back, arm support', 'she sits on a tall stool with one leg crossed over the other, leaning back on her hands'],
    ['Hugging knees', 'sitting, hugging own legs, knees up, head on knees', 'she sits on the floor hugging her knees to her chest, resting her chin on them'],
    ['Seiza', 'seiza, sitting, hands on own lap', 'she kneels in seiza, sitting back on her heels with her hands resting in her lap'],
    ['Wariza', 'wariza, sitting, hands between legs', 'she sits on the floor with her legs folded out to each side and her hands between her knees'],
    ['Backward on a chair', 'sitting backwards, chair, arms on backrest, head rest', 'she sits backward on a chair with her arms folded on the backrest, resting her chin on them'],
    ['Chin in hand', 'sitting, table, head rest, hand on own cheek, looking at viewer', 'she sits at a table resting her cheek on one hand, looking at the camera'],
    ['Legs dangling', 'sitting, on ledge, legs dangling, hands on ledge', 'she sits on a ledge with her legs dangling and her hands resting on the edge'],
    ['Squatting', 'squatting, hands on own knees, looking at viewer', 'she squats down low with her hands resting on her knees, looking up at the camera'],
    ['Cross-legged', 'sitting, indian style, hands on own knees', 'she sits cross-legged on the floor with her hands on her knees'],
  ]),
  ...P('Lying', [
    ['On her back', 'lying, on back, arms up, hair spread out', 'she lies on her back with her arms above her head and her hair spread out around her'],
    ['On her stomach, feet up', 'lying, on stomach, legs up, crossed ankles, head rest', 'she lies on her stomach with her feet kicked up behind her and her chin resting in her hands'],
    ['On her side', 'lying, on side, head rest, hand on own head', 'she lies on her side, propping her head up on one hand'],
    ['Curled up asleep', 'lying, on side, fetal position, sleeping, closed eyes', 'she lies curled up on her side, sleeping peacefully'],
    ['Leaning back on elbows', 'reclining, leaning back, on elbows, knees up', 'she reclines on her elbows with her knees bent, looking toward the camera'],
    ['Upside down', 'lying, on back, upside-down, looking at viewer, smile', 'she lies on her back with her head toward the camera, seen upside down, smiling'],
  ]),
  ...P('Action', [
    ['Twirl', 'twirling, skirt flip, spinning, looking back, laughing', 'she twirls playfully, her skirt flaring out and her hair swinging, laughing over her shoulder at the camera'],
    ['Walking', 'walking, looking at viewer, swinging arms', 'she walks toward the camera with a relaxed stride'],
    ['Running', 'running, motion blur, floating hair', 'she runs forward, her hair flowing behind her'],
    ['Jumping', 'jumping, arms up, midair, open mouth', 'she leaps into the air with both arms raised, mouth open in excitement'],
    ['Dancing', 'dancing, arm up, leg up, dynamic pose', 'she dances with one arm raised and one leg lifted, full of motion'],
    ['Fighting stance', 'fighting stance, clenched hands, serious', 'she takes a fighting stance with her fists raised and a serious expression'],
    ['Reaching out', 'reaching towards viewer, outstretched arm, foreshortening', 'she reaches one hand out toward the camera, her fingers close to the lens'],
    ['High kick', 'kicking, high kick, leg up', 'she throws a high kick, one leg raised above her waist'],
    ['Hair in the wind', 'wind, floating hair, holding own hair, looking away', 'she holds her hair back as the wind blows it, looking off to the side'],
  ]),
  ...P('Cute / idol', [
    ['Peace sign and wink', 'peace sign, v, one eye closed, head tilt, ;d', 'she makes a peace sign next to her face with one hand and winks, tilting her head'],
    ['Heart hands', 'heart hands, blush, smile, leaning to the side', 'she holds both hands in a heart shape in front of her chest, leaning to one side'],
    ['Blowing a kiss', 'blowing kiss, standing on one leg, knee up', 'she blows a kiss toward the camera, one knee bent inward and her heel lifted'],
    ['Tugging her braid', 'holding own braid, looking up, looking at viewer', 'she playfully tugs on the end of her braid with both hands, looking up at the camera'],
    ['Cat paws', 'paw pose, :3, head tilt', 'she curls her hands into little cat paws near her face, grinning playfully'],
    ['Shush', 'finger to mouth, shushing, one eye closed', 'she raises one finger to her lips in a playful shushing gesture'],
    ['Waving', 'waving, open mouth, :d', 'she waves happily at the camera with a big open smile'],
    ['Hands on cheeks', 'hands on own cheeks, blush, happy', 'she presses both hands to her cheeks, blushing and smiling'],
    ['Idol on stage', 'idol, holding microphone, singing, arm up, wink', 'she holds a microphone and sings, raising her free arm toward the crowd'],
  ]),
  ...P('Hands & gestures', [
    ['Thumbs up', 'thumbs up, smile', 'she gives a cheerful thumbs up'],
    ['Pointing at you', 'pointing at viewer, smirk', 'she points straight at the camera with a playful smirk'],
    ['Hand on heart', 'hand on own chest, closed eyes, gentle smile', 'she rests one hand over her heart with a gentle smile'],
    ['OK sign', 'ok sign, one eye closed', 'she makes an OK sign with one hand and winks'],
    ['Warm cup', 'holding cup, both hands, steam, looking at viewer', 'she holds a warm cup in both hands close to her face'],
    ['Laughing behind a hand', 'covering own mouth, laughing, closed eyes', 'she laughs and covers her mouth with one hand'],
    ['Salute', 'salute, smile, one eye closed', 'she gives a playful salute with a wink'],
    ['Thinking', 'hand on own chin, thinking, looking up', 'she rests a finger on her chin, looking up thoughtfully'],
  ]),
  ...P('Camera & framing', [
    ['Full body', 'full body', 'a full-body shot showing her from head to toe'],
    ['Cowboy shot', 'cowboy shot', 'framed from the thighs up'],
    ['Upper body', 'upper body', 'an upper-body shot from the waist up'],
    ['Close-up', 'portrait, close-up, face focus', 'a close-up portrait focused on her face'],
    ['From above', 'from above, looking up, looking at viewer', 'seen from a high angle above her as she looks up at the camera'],
    ['From below', 'from below, looking down, looking at viewer', 'seen from a low angle below her as she looks down at the camera'],
    ['From the side', 'from side, profile', 'seen from the side in profile'],
    ['From behind', 'from behind, looking back', 'seen from behind as she glances back'],
    ['Tilted camera', 'dutch angle', 'shot at a tilted, dutch angle'],
    ['Selfie', 'selfie, holding phone, arm out, pov', 'she takes a selfie, holding the phone out at arm\'s length'],
  ]),
  ...P('Standing', [
    ['Hands in pockets', 'standing, hands in pockets, looking to the side, relaxed', 'she stands relaxed with both hands in her pockets, looking off to the side'],
    ['Looking up at the sky', 'standing, looking up, hand shading eyes, wind', 'she stands looking up at the sky, one hand shading her eyes, hair moving in the wind'],
    ['Walking toward the viewer', 'walking, looking at viewer, smile, arms swinging', 'she walks toward the camera mid-step with a smile'],
    ['Hand reaching out', 'reaching towards viewer, outstretched hand, foreshortening, smile', 'she reaches her hand out toward the camera with a warm smile'],
  ]),
  ...P('Sitting', [
    ['Sitting on a desk', 'sitting on desk, legs crossed, hands on desk, smile', 'she sits on the edge of a desk with her legs crossed, hands resting at her sides'],
    ['Cross-legged on the floor', 'sitting, indian style, on floor, hands on own knees, smile', 'she sits cross-legged on the floor with her hands on her knees'],
  ]),
  ...P('Lying', [
    ['Lying on the stomach, legs up', 'lying, on stomach, legs up, the pose, chin rest, smile', 'she lies on her stomach with her feet kicked up behind her, chin resting on her hands'],
    ['Starfish', 'lying, on back, spread arms, spread legs, closed eyes, from above', 'she lies flat on her back with her arms and legs spread out, eyes closed, seen from above'],
    ['Hugging a pillow', 'lying, on side, hugging object, pillow, sleepy, half-closed eyes', 'she lies on her side hugging a pillow, sleepy, eyes half closed'],
  ]),
  ...P('Action', [
    ['Running toward the viewer', 'running, looking at viewer, outstretched arm, motion blur', 'she runs straight at the camera, one arm reaching forward'],
    ['Mid-air jump', 'jumping, midair, arms up, legs apart, happy, open mouth', 'she leaps into the air with her arms up and legs apart, shouting happily'],
    ['Sword stance', 'holding sword, fighting stance, serious, looking at viewer', 'she holds a sword in a ready stance, serious, eyes locked on the viewer'],
    ['Casting a spell', 'casting spell, outstretched arm, magic, glowing, floating hair', 'she casts a spell with one arm outstretched, magic glowing around her hand, hair floating'],
    ['Drawing a bow', 'drawing bow, holding bow (weapon), arrow, aiming, one eye closed', 'she draws a bow, one eye closed, aiming at something out of frame'],
  ]),
  ...P('Cute / idol', [
    ['Finger on lips', 'finger to mouth, shushing, index finger raised, wink', 'she holds a finger to her lips and winks'],
    ['Double peace, tongue out', 'double v, tongue out, one eye closed, leaning forward', 'she leans forward flashing a double peace sign with her tongue out and one eye closed'],
  ]),
  ...P('Hands & gestures', [
    ['Finger gun', 'finger gun, pointing at viewer, one eye closed, grin', 'she points a finger gun at the camera, one eye closed, grinning'],
    ['Hand on cheek', 'hand on own cheek, head tilt, closed mouth, smile', 'she rests one hand on her cheek, head tilted, smiling softly'],
  ]),
  ...P('Camera & framing', [
    ['Low angle', 'from below, looking down at viewer, standing, wide shot', 'shot from a low angle, she looks down toward the camera'],
    ['Fisheye close-up', 'fisheye, close-up, looking at viewer, leaning in', 'a fisheye close-up as she leans right into the lens'],
    ['Upside-down portrait', 'upside-down, portrait, hanging, looking at viewer, floating hair', 'her face framed upside down, hair hanging, looking at the viewer'],
  ]),
  ...P('Everyday', [
    ['Drinking coffee', 'holding cup, drinking, steam, sitting, cafe', 'she sits with a warm cup in both hands, taking a sip'],
    ['Reading a book', 'reading, holding book, sitting, looking down, glasses', 'she sits reading a book, eyes on the page'],
    ['On the phone', 'holding phone, talking on phone, hand on own ear, smile, walking', 'she walks while talking on the phone with a smile'],
    ['Under an umbrella', 'holding umbrella, rain, standing, looking at viewer', 'she stands in the rain under an umbrella, looking at the viewer'],
    ['Eating', 'eating, holding food, open mouth, happy', 'she takes a bite of something, happy'],
    ['Cooking', 'cooking, apron, holding spatula, kitchen, smile', 'she cooks at the stove in an apron, smiling'],
    ['Looking out of the window', 'looking out window, window, sitting, hand on glass, profile', 'she sits by the window with one hand on the glass, seen in profile'],
    ['Headphones on', 'headphones, listening to music, closed eyes, sitting, head bob', 'she sits with headphones on, eyes closed, lost in the music'],
    ['Carrying shopping bags', 'holding bag, shopping bag, walking, city, smile', 'she walks through the city carrying shopping bags'],
  ]),
  ...P('Two people', [
    ['Holding hands', '2girls, holding hands, walking, side by side, smile', 'the two walk side by side holding hands'],
    ['Hug from behind', '2girls, hug from behind, arms around waist, surprised, blush', 'one hugs the other from behind, arms around her waist, the other surprised and blushing'],
    ['Back to back', '2girls, back-to-back, standing, arms crossed, looking at viewer', 'the two stand back to back with their arms crossed'],
    ['Piggyback', '2girls, piggyback, carrying, laughing', 'one carries the other on her back, both laughing'],
    ['Sharing an umbrella', '2girls, shared umbrella, rain, walking, close', 'the two share one umbrella in the rain, walking close together'],
    ['Head pat', '2girls, headpat, hand on another\'s head, blush, closed eyes', 'one pats the other on the head; the other blushes with her eyes closed'],
    ['Leaning on a shoulder', '2girls, head on another\'s shoulder, sitting, sleeping, leaning', 'they sit side by side, one asleep with her head on the other\'s shoulder'],
    ['Face to face', '2girls, face-to-face, eye contact, close, hands on another\'s shoulders', 'the two stand close, face to face, eyes locked'],
  ]),
  ...P('Standing', [
    ['Arms stretched up', 'standing, arms up, stretching, closed eyes, smile', 'she stands stretching both arms high above her head, eyes closed in a contented smile'],
    ['Hands clasped in front', 'standing, own hands together, hands clasped, looking at viewer, shy', 'she stands with her hands clasped in front of her, looking at the camera a little shyly'],
    ['Leaning on a railing', 'leaning on railing, railing, looking afar, wind, from side', 'she leans on a railing looking into the distance, the wind in her hair'],
    ['One hand on the wall', 'standing, hand on wall, looking back, from behind, smile', 'she rests one hand on the wall and glances back over her shoulder'],
    ['Hugging herself', 'standing, self hug, crossed arms, cold, closed eyes', 'she hugs her own arms around herself as if against the cold'],
  ]),
  ...P('Sitting', [
    ['On a swing', 'sitting, swing, holding rope, legs together, looking at viewer, smile', 'she sits on a swing holding the ropes, smiling at the camera'],
    ['Sitting on stairs', 'sitting, stairs, knees together, hands on own knees, looking up', 'she sits on the stairs with her knees together, looking up at the camera'],
    ['Chin in hands', 'sitting, head rest, hands on own chin, elbows on table, bored', 'she sits with her elbows on the table and her chin in her hands'],
    ['Sitting sideways in a chair', 'sitting sideways, chair, legs over armrest, relaxed, looking at viewer', 'she sits sideways in an armchair with her legs over the armrest'],
    ['Knees to chest', 'sitting, knees to chest, hugging own legs, looking at viewer, on floor', 'she sits on the floor hugging her knees to her chest'],
  ]),
  ...P('Lying', [
    ['Lying in the grass', 'lying, on back, grass, arms behind head, looking up, sky', 'she lies on her back in the grass with her hands behind her head, looking up at the sky'],
    ['Reading lying down', 'lying, on stomach, reading, holding book, kicking legs, smile', 'she lies on her stomach reading a book, legs kicking idly'],
    ['Lying on a sofa', 'lying, on couch, on side, head rest, blanket, relaxed', 'she lies on the sofa on her side under a blanket, relaxed'],
  ]),
  ...P('Action', [
    ['Riding a bicycle', 'riding bicycle, bicycle, wind, looking at viewer, smile', 'she rides a bicycle toward the camera, hair in the wind'],
    ['Catching rain', 'outstretched hand, rain, palm up, looking up, smile', 'she holds a hand out palm up to catch the rain, looking up with a smile'],
    ['Throwing a ball', 'throwing, holding ball, arm up, dynamic pose, open mouth', 'she winds up to throw a ball, one arm raised'],
    ['Skateboarding', 'skateboarding, skateboard, arms out, balancing, grin', 'she rides a skateboard with her arms out for balance, grinning'],
    ['Landing from a jump', 'landing, crouching, one knee up, hand on ground, looking at viewer, serious', 'she lands from a jump in a crouch, one hand on the ground'],
  ]),
  ...P('Cute / idol', [
    ['Peeking around a corner', 'peeking out, hiding, hands on wall, looking at viewer, smile', 'she peeks around a corner at the camera, hands on the wall'],
    ['Pout', 'pout, puffy cheeks, crossed arms, looking away, blush', 'she pouts with puffed cheeks and crossed arms, looking away'],
    ['Finger heart', 'finger heart, one eye closed, smile, head tilt', 'she makes a little finger heart next to her face and winks'],
    ['Hiding behind her hands', 'covering own eyes, hands over eyes, peeking through fingers, blush, smile', 'she hides behind her hands, peeking through her fingers'],
    ['Holding a plushie', 'holding stuffed toy, stuffed animal, hugging object, smile, looking at viewer', 'she hugs a plushie to her chest, smiling at the camera'],
  ]),
  ...P('Hands & gestures', [
    ['Stretching out both hands', 'outstretched arms, reaching towards viewer, both hands, smile, foreshortening', 'she reaches both hands out toward the camera, inviting'],
    ['Holding a flower', 'holding flower, flower, smelling flower, closed eyes, gentle smile', 'she holds a single flower up to her nose, eyes closed'],
    ['Tucking hair behind her ear', 'hair tucking, adjusting hair, hand in own hair, looking at viewer, light smile', 'she tucks a strand of hair behind her ear, smiling lightly'],
    ['Crossed fingers', 'crossed fingers, one eye closed, grin, hopeful', 'she holds up crossed fingers with a hopeful grin'],
    ['Cupping her ear', 'hand on own ear, listening, leaning forward, curious', 'she cups a hand behind her ear, leaning in to listen'],
  ]),
  ...P('Camera & framing', [
    ['Over-the-shoulder shot', 'from behind, over shoulder, out of frame, looking ahead', 'the camera looks over her shoulder at what she sees'],
    ['Eye-level portrait', 'portrait, straight-on, eye contact, looking at viewer, neutral expression', 'a straight-on portrait at eye level, looking right at the camera'],
    ['Wide shot', 'wide shot, scenery, small figure, standing, landscape', 'a wide shot with her small in the frame against the scenery'],
    ['Reflection in a puddle', 'reflection, puddle, from above, rain, looking down', 'seen from above with her reflection in a puddle'],
  ]),
  ...P('Everyday', [
    ['Brushing her hair', 'brushing hair, holding hairbrush, mirror, sitting, morning', 'she sits at a mirror brushing her hair in the morning light'],
    ['Watering plants', 'watering can, watering plants, plant, smile, standing', 'she waters the plants with a watering can, smiling'],
    ['Studying', 'writing, holding pencil, notebook, desk, sitting, serious', 'she sits at a desk writing in a notebook, concentrating'],
    ['Petting a cat', 'petting, cat, crouching, smile, looking down', 'she crouches to pet a cat, smiling down at it'],
    ['Waiting at a bus stop', 'bus stop, standing, holding bag, looking at phone, evening', 'she waits at a bus stop looking at her phone'],
    ['Stretching after waking up', 'waking up, stretching, arms up, yawning, on bed, messy hair, pajamas', 'she sits up in bed stretching and yawning, hair a mess'],
  ]),
  ...P('Two people', [
    ['Whispering a secret', '2girls, whispering, hand on another\'s ear, surprised, smile', 'one whispers into the other\'s ear, who looks surprised'],
    ['Fixing her hair', '2girls, adjusting another\'s hair, standing, close, smile', 'one fixes the other\'s hair, standing close'],
    ['High five', '2girls, high five, jumping, laughing, dynamic', 'the two jump into a high five, laughing'],
    ['Sharing earphones', '2girls, shared earphones, earphones, sitting, side by side, smile', 'the two sit side by side sharing one pair of earphones'],
    ['Carrying her, bridal style', '2girls, princess carry, carrying person, blush, surprised', 'one carries the other bridal style, who blushes in surprise'],
    ['Taking a photo together', '2girls, selfie, holding phone, cheek-to-cheek, peace sign, smile', 'the two squeeze cheek to cheek for a selfie, one making a peace sign'],
  ]),
  ...P('Spicy', [
    ['On the bed, on her back', 'lying, on back, on bed, arms up, looking at viewer, blush', 'she lies on her back on the bed with her arms up by her head, looking at the viewer with a blush'],
    ['Lying on her side', 'lying, on side, head rest, on bed, seductive smile, looking at viewer', 'she lies on her side on the bed, head propped on her hand, smiling seductively'],
    ['On all fours', 'all fours, on bed, looking back, from behind, blush', 'she is on all fours on the bed, glancing back over her shoulder'],
    ['Bent over', 'bent over, hands on own knees, from behind, looking back, smile', 'she bends over with her hands on her knees, looking back at the viewer'],
    ['Straddling', 'straddling, pov, looking down at viewer, hands on own thighs, smile', 'seen from below, she straddles the viewer, hands on her thighs, smiling down'],
    ['Sitting, legs spread', 'sitting, spread legs, m legs, on bed, hands between legs, blush', 'she sits on the bed with her legs spread and her hands between them, blushing'],
    ['Legs up', 'on back, legs up, holding own legs, pov, looking at viewer', 'on her back with her legs lifted and held, looking up at the viewer'],
    ['Arched back', 'arched back, on back, arms up, closed eyes, parted lips', 'she arches her back on the bed, arms up, eyes closed, lips parted'],
    ['Presenting from behind', 'from behind, ass, all fours, presenting, looking back', 'on all fours seen from behind, looking back over her shoulder'],
    ['Face down, hips up', 'top-down bottom-up, on bed, face down, ass up, from side', 'face down on the bed with her hips raised, seen from the side'],
    ['Undressing', 'undressing, pulling down own shirt, off shoulder, blush, looking at viewer', 'she pulls her top down off one shoulder, blushing, eyes on the viewer'],
    ['Lifting her skirt', 'skirt lift, lifting own clothes, looking at viewer, blush, standing', 'she lifts the hem of her skirt, blushing, looking at the viewer'],
    ['Pinned to the wall', 'against wall, arms up, wrists held, kabedon, pov, blush', 'pinned to the wall with her wrists held above her head, seen from the viewer\'s side'],
    ['Over the shoulder in the mirror', 'from behind, mirror, reflection, looking at mirror, ass, hand on own hip', 'seen from behind as she checks herself in the mirror, hand on her hip'],
    ['Kneeling, looking up', 'kneeling, looking up, pov, hands on own thighs, parted lips', 'she kneels looking up at the viewer, hands on her thighs, lips parted'],
    ['Stretching on the bed', 'on bed, kneeling, arms up, stretching, arched back, from side', 'she kneels on the bed stretching her arms up, back arched, seen from the side'],
    ['Sitting on the edge of the bed', 'sitting, on bed, legs crossed, leaning back, arm support, seductive smile, looking at viewer', 'she sits on the edge of the bed, legs crossed, leaning back on her arms, smiling at the viewer'],
    ['Lifting her hair', 'from behind, holding own hair, hair up, nape, looking back, light smile', 'seen from behind, she lifts her hair off her neck and glances back'],
    ['Head on the viewer\'s lap', 'lying, head on lap, pov, looking up, blush, on bed', 'she lies with her head on the viewer\'s lap, looking up at them'],
    ['Leaning in close', 'pov, close-up, hand on another\'s cheek, looking at viewer, half-closed eyes, parted lips', 'close up, her hand on the viewer\'s cheek, eyes half closed, lips parted'],
    ['Kneeling, facing away', 'kneeling, from behind, on bed, looking back, hand on own hip, blush', 'she kneels on the bed facing away, a hand on her hip, looking back'],
    ['Curled up with a pillow', 'lying, on side, hugging object, pillow, on bed, half-closed eyes, blush', 'she lies on her side hugging a pillow, eyes half closed'],
    ['Lying back, legs crossed', 'lying, on back, crossed legs, legs up, on bed, from above, looking at viewer', 'on her back on the bed with her legs raised and crossed, seen from above'],
    ['In the bath', 'bath, bathtub, water, steam, wet hair, looking at viewer, blush, upper body', 'in the bath, steam rising, wet hair, looking at the viewer'],
    ['Just out of the shower', 'naked towel, towel, wet hair, bathroom, looking at viewer, blush, upper body', 'wrapped in a towel with wet hair, looking at the viewer'],
    ['Leaning back on the viewer', 'pov, leaning back, between legs, sitting, head on another\'s chest, looking up, blush', 'she sits between the viewer\'s legs, leaning back against them, looking up'],
    ['Adjusting a stocking', 'adjusting clothes, thighhighs, sitting, on bed, looking at viewer, light smile', 'sitting on the bed, she adjusts a stocking, glancing at the viewer'],
    ['Heart hands on her chest', 'heart hands, hands on own chest, cleavage, looking at viewer, blush, smile', 'she makes a heart with her hands held over her chest, blushing at the camera'],
    ['Lifting her shirt', 'shirt lift, lifting own clothes, midriff, navel, looking at viewer, blush', 'she lifts the hem of her shirt a little, showing her midriff, blushing'],
    ['Pulling her collar down', 'clothes pull, shirt pull, collarbone, cleavage, looking at viewer, seductive smile', 'she pulls her collar down a little, with a teasing smile'],
    ['Strap slipping', 'strap slip, off shoulder, bare shoulders, looking at viewer, blush, light smile', 'a strap slips off her shoulder as she looks at the camera'],
    ['Wrapped in a towel', 'naked towel, towel, holding towel, wet hair, steam, looking at viewer, blush', 'she holds a towel wrapped around herself, hair still wet'],
    ['Wet shirt', 'wet clothes, wet shirt, see-through, rain, holding own arm, looking at viewer, blush', 'caught in the rain, her wet shirt clings as she hugs one arm'],
    ['Adjusting her bikini', 'bikini, adjusting clothes, adjusting swimsuit, beach, looking at viewer, smile', 'she adjusts her bikini top on the beach, glancing at the camera'],
    ['Cat pose on the bed', 'all fours, on bed, paw pose, cat pose, looking at viewer, :3', 'on all fours on the bed, she curls one hand into a cat paw at the camera'],
    ['Sitting on the viewer\'s lap', 'sitting on lap, pov, straddling, hands on another\'s shoulders, looking at viewer, blush', 'she sits on your lap facing you, hands on your shoulders'],
    ['Lying on her stomach, looking back', 'lying, on stomach, on bed, looking back, ass, legs up, smile', 'she lies on her stomach on the bed and looks back at the camera, feet in the air'],
    ['Licking an ice cream', 'licking, ice cream, tongue out, holding food, looking at viewer, half-closed eyes', 'she licks an ice cream slowly, eyes half closed on the camera'],
    ['Nightgown stretch', 'nightgown, stretching, arms up, on bed, sleepy, half-closed eyes, strap slip', 'she stretches in her nightgown on the bed, one strap slipping'],
    ['Zipping down', 'unzipping, zipper pull tab, cleavage, looking at viewer, seductive smile', 'she pulls her zipper down a little, with a slow smile'],
    ['Bending over the table', 'bent over, table, from behind, looking back, ass, skirt, blush', 'she bends over the table and looks back over her shoulder'],
    ['Hands squeezing her chest', 'hands on own chest, breast hold, arms under breasts, looking at viewer, blush, embarrassed', 'she presses her arms under her chest, embarrassed'],
    ['Thighs together', 'sitting, legs together, knees together, hands between legs, thighs, looking at viewer, blush', 'she sits with her knees pressed together and her hands between her thighs'],
    ['Unbuttoning', 'unbuttoning, open collar, looking at viewer, blush, half-closed eyes, upper body', 'she undoes a button at her collar, eyes half closed, looking at the viewer'],
  ]),
];

// Tags for the Danbooru-trained types (Anima, SDXL / Illustrious / NoobAI, SD 1.5), sentences for the rest (Krea 2, Flux, Qwen…).
export const poseForm = (arch, checkpoint = '') => ['anima', 'xl', 'sd'].includes(arch) || (!arch && !/krea|flux|qwen|klein/i.test(checkpoint)) ? 'tags' : 'text';
const clean = s => String(s).replace(/[{}|]/g, ' ').replace(/\s+/g, ' ').trim(); // these would break a {a|b} slot
// One pose as plain text, several as a Dynamic Prompts slot that picks one per image.
export function poseSlot(options) {
  const o = [...new Set(options.map(clean).filter(Boolean))];
  return o.length > 1 ? `{${o.join('|')}}` : o[0] || '';
}
// The first {a|b} slot in the prompt that holds poses: an option matches a library pose, or most options use pose words.
const POSE_WORDS = /\b(stand(s|ing)?|sit(s|ting)?|seiza|wariza|lie(s)?|lying|kneel(s|ing)?|squat(s|ting)?|lean(s|ing)?|crouch|reclin\w*|pose|posing|arms?|hands?|legs?|knees?|hips?|shoulder|crossed|twirl\w*|walk(s|ing)?|run(s|ning)?|jump\w*|danc\w*|wav(e|es|ing)|peace sign|v sign|wink\w*|salute|kiss|from (above|below|side|behind)|looking (back|at|up|down|away)|over shoulder|cowboy shot|full body|upper body|close-up|head tilt|tilting)\b/i;
export function findPoseSlot(prompt, known = []) {
  const set = new Set(known.map(k => clean(k).toLowerCase()));
  for (const m of prompt.matchAll(/\{([^{}]*\|[^{}]*)\}/g)) {
    const opts = m[1].split('|').map(o => o.replace(/^\s*[\d.]+::/, '').trim()).filter(Boolean); // {2::a|b} weights
    if (opts.some(o => set.has(clean(o).toLowerCase())) || opts.filter(o => POSE_WORDS.test(o)).length * 2 > opts.length)
      return { start: m.index, end: m.index + m[0].length, count: opts.length };
  }
  return null;
}
// Put a pose into the prompt: over the slot if one is given, else at the cursor, with commas around it as needed.
// Comma-separated parts (also lorapick.js). Are all these tags in the prompt, each as its own part? (case apart; a {a|b}
// slot's choices count too). A pose with several tags went in as several parts.
const partsOf = s => String(s).split(',').map(p => p.trim().toLowerCase()).filter(Boolean);
export const hasParts = (prompt, tags) => { const have = new Set(prompt.split(/[,{}|\n]/).map(p => p.trim().toLowerCase())), want = partsOf(tags.join(',')); return want.length > 0 && want.every(w => have.has(w)); };
export const hasPiece = (prompt, piece) => hasParts(prompt, [piece]);
// The prompt without those tags: the last copy of each, once (a "smile" the user typed before the pose stays), commas tidied.
export function removeParts(prompt, tags) {
  const lines = prompt.split('\n').map(l => l.split(','));
  for (const w of partsOf(tags.join(','))) {
    outer: for (let i = lines.length - 1; i >= 0; i--) for (let j = lines[i].length - 1; j >= 0; j--) if (lines[i][j].trim().toLowerCase() === w) { lines[i].splice(j, 1); break outer; }
  }
  return tidy(lines.map(l => l.join(',')).join('\n'));
}
export const tidy = s => s.replace(/,\s*,/g, ',').replace(/^[ \t]*,?[ \t]*/gm, '').replace(/[ \t]+,/g, ',').replace(/,[ \t]*$/gm, '').replace(/,(?=\S)/g, ', ');
export const removePiece = (prompt, piece) => removeParts(prompt, [piece]);
export function putPose(prompt, piece, at, slot) {
  if (slot) return { value: prompt.slice(0, slot.start) + piece + prompt.slice(slot.end), cursor: slot.start + piece.length };
  const before = prompt.slice(0, at), after = prompt.slice(at);
  const sep = !before.trim() || /\n[ \t]*$/.test(before) ? '' : /[,.;:!?]\s*$/.test(before) ? (/\s$/.test(before) ? '' : ' ') : ', ';
  const tail = after.trim() && !/^\s*[,.;\n]/.test(after) ? ', ' : '';
  return { value: before + sep + piece + tail + after.replace(/^[ \t]+/, tail ? '' : '$&'), cursor: (before + sep + piece).length };
}

if (globalThis.document) setup();

function setup() {
  const dlg = $('#poseDlg');
  const read = (k, d) => { try { return JSON.parse(store.get(k)) ?? d; } catch { return d; } };
  let tab = 'lib', cat = 'All', form = store.get('poseForm', 'auto'), ticks = new Set(read('poseTicks', [])), editing = null, ref = null, slotChoice = 'replace';
  const favs = new Set(read('poseFavs', [])); // the hearts: favorites come first and have their own group
  const poses = () => D.poses?.length ? D.poses : BUILTIN_POSES; // the user's own list once they change anything
  const familyOf = f => f.arch || (isKrea(f) ? 'krea' : /anima/i.test(f.checkpoint) ? 'anima' : '');
  const curForm = () => form === 'auto' ? poseForm(readForm().arch, readForm().checkpoint) : form;
  const known = () => poses().flatMap(p => [p.tags, p.text]);
  const slotNow = () => findPoseSlot($('#prompt').value, known());
  // The prompt without its random pose slot: when the pose comes from a picture, the slot would fight it.
  const dropSlot = p => { const s = findPoseSlot(p, known()); if (!s) return p; const a = p.slice(0, s.start).replace(/[,\s]*$/, ''); return a + (a ? p.slice(s.end) : p.slice(s.end).replace(/^[,\s]+/, '')); };

  // ---------- library ----------
  function render() {
    const words = $('#poseSearch').value.toLowerCase().split(/\s+/).filter(Boolean), fm = curForm(), list = poses();
    const nFav = poses().filter(p => favs.has(p.name)).length;
    $('#poseCats').innerHTML = ['All', ...(nFav ? ['Favorites'] : []), ...POSE_CATS, 'Selected'].map(c => `<button data-c="${esc(c)}"${c === cat ? ' class="on"' : ''}>${esc(c)}${c === 'Selected' && ticks.size ? ` (${ticks.size})` : c === 'Favorites' ? ` (${nFav})` : ''}</button>`).join('');
    const a = readForm().arch;
    $$('#poseForm button').forEach(b => { b.classList.toggle('on', b.dataset.f === form); if (b.dataset.f === 'auto') b.textContent = `Auto: ${poseForm(a, readForm().checkpoint) === 'tags' ? 'tags' : 'sentences'}${a ? ` for ${archLabel(a)}` : ''}`; });
    const shown = list.map((p, i) => [p, i]).filter(([p]) => (cat === 'All' || (cat === 'Selected' ? ticks.has(p.name) : cat === 'Favorites' ? favs.has(p.name) : p.cat === cat))
      && words.every(w => `${p.name} ${p.tags} ${p.text} ${p.cat}`.toLowerCase().includes(w)))
      .sort((a, b) => favs.has(b[0].name) - favs.has(a[0].name)); // favorites first (a stable sort keeps the rest in order)
    $('#poseList').innerHTML = (editing === -1 ? editor({ cat: cat in { All: 1, Selected: 1, Favorites: 1 } ? POSE_CATS[0] : cat, name: '', tags: '', text: '' }, -1) : '') + shown.map(([p, i]) => editing === i ? editor(p, i) :
      `<div class="poserow${favs.has(p.name) ? ' fav' : ''}"><input type="checkbox" data-tick="${i}" aria-label="Select ${esc(p.name)} for a random slot"${ticks.has(p.name) ? ' checked' : ''}>` +
      `<button class="posepick${hasPiece($('#prompt').value, clean(fm === 'tags' ? p.tags : p.text)) ? ' on' : ''}" data-i="${i}" title="${hasPiece($('#prompt').value, clean(fm === 'tags' ? p.tags : p.text)) ? 'In the prompt: click to take it out' : 'Add this pose to the prompt'}"><b>${esc(p.name)}</b><span class="hint">${esc(fm === 'tags' ? p.tags : p.text)}</span></button>` +
      `<button class="mini posefav" data-fav="${i}" aria-pressed="${favs.has(p.name)}" title="${favs.has(p.name) ? 'Favorite: click to take it out of your favorites' : 'Add to your favorites'}" aria-label="Favorite">${icon('heart')}</button><button class="mini" data-edit="${i}">Edit</button></div>`).join('')
      || '<div class="empty"><b>No pose matches that</b><span>Try another word, or press + New pose.</span></div>';
    const slot = slotNow();
    $('#poseSlotRow').hidden = !slot;
    if (slot) $('#poseSlotText').textContent = `Your prompt already has a random pose slot (${plural(slot.count, 'choice')}).`;
    $$('#poseSlotSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === slotChoice));
    $('#poseRandom').disabled = ticks.size < 2;
    $('#poseRandom').textContent = ticks.size < 2 ? 'Random from selected (select 2 or more)' : `Random from ${ticks.size} selected`;
  }
  const editor = (p, i) => `<div class="poseedit" data-i="${i}">
    <div class="two"><label><span class="lbl">Name</span><input class="pe-name" value="${esc(p.name)}"></label>
      <div><label class="lbl">Category</label><select class="pe-cat">${POSE_CATS.map(c => `<option${c === p.cat ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select></div></div>
    <label class="lbl">Tags (Anima, Illustrious)</label><input class="pe-tags" value="${esc(p.tags)}" placeholder="leaning forward, hands on own knees, smile">
    <label class="lbl">Sentence (Krea 2)</label><textarea class="pe-text" rows="2" placeholder="she leans forward toward the camera with her hands on her knees">${esc(p.text)}</textarea>
    <div class="row small"><button class="primary pe-save" type="button">Save</button><button class="ghost pe-cancel" type="button">Cancel</button>${i >= 0 ? '<button class="ghost danger pe-del" type="button">Delete</button>' : ''}</div></div>`;
  async function saveList(list, msg) {
    D.poses = list; editing = null; render();
    try { if (await persist('poses')) toast(msg); } catch (e) { toast('Could not save: ' + e.message, 'bad'); }
  }
  function insert(piece, what) {
    const ta = $('#prompt'), slot = slotChoice === 'replace' ? slotNow() : null;
    const r = putPose(ta.value, piece, ta.selectionEnd ?? ta.value.length, slot);
    window.Undo?.mark(`Added pose: ${what}`);
    ta.value = r.value; ta.selectionStart = ta.selectionEnd = r.cursor; remember(); syncUI();
    dlg.close(); landed('#prompt', slot ? `Pose slot replaced: ${what}` : `Added: ${what}`);
  }
  $('#poseList').addEventListener('change', e => {
    const i = e.target.dataset.tick; if (i === undefined) return;
    const n = poses()[+i].name; e.target.checked ? ticks.add(n) : ticks.delete(n);
    store.set('poseTicks', JSON.stringify([...ticks])); render();
  });
  $('#poseList').addEventListener('click', e => {
    const pick = e.target.closest('.posepick'), ed = e.target.closest('[data-edit]'), fv = e.target.closest('[data-fav]'), box = e.target.closest('.poseedit');
    if (fv) { const n = poses()[+fv.dataset.fav].name; favs.has(n) ? favs.delete(n) : favs.add(n); store.set('poseFavs', JSON.stringify([...favs])); if (cat === 'Favorites' && !favs.size) cat = 'All'; return render(); }
    if (pick) {
      const p = poses()[+pick.dataset.i], piece = clean(curForm() === 'tags' ? p.tags : p.text), ta = $('#prompt');
      if (!hasPiece(ta.value, piece)) return insert(piece, p.name);
      window.Undo?.mark(`Removed pose: ${p.name}`); ta.value = removePiece(ta.value, piece); remember(); syncUI(); render(); return toast(`Removed: ${p.name}`);
    }
    if (ed) { editing = +ed.dataset.edit; return render(); }
    if (!box) return;
    const i = +box.dataset.i, list = [...poses()];
    if (e.target.closest('.pe-cancel')) { editing = null; return render(); }
    if (e.target.closest('.pe-del')) { ask(`Delete the pose “${list[i].name}”?`, { danger: true }).then(ok => { if (ok) { ticks.delete(list[i].name); favs.delete(list[i].name); store.set('poseFavs', JSON.stringify([...favs])); list.splice(i, 1); saveList(list, 'Pose deleted'); } }); return; }
    if (!e.target.closest('.pe-save')) return;
    const p = { cat: box.querySelector('.pe-cat').value, name: box.querySelector('.pe-name').value.trim(), tags: clean(box.querySelector('.pe-tags').value), text: clean(box.querySelector('.pe-text').value) };
    if (!p.name || !(p.tags || p.text)) return toast('Give it a name and tags or a sentence', 'bad');
    if (list.some((x, j) => j !== i && x.name === p.name)) return toast('Another pose already has that name', 'bad');
    if (i >= 0 && ticks.delete(list[i].name)) ticks.add(p.name);
    if (i >= 0 && favs.delete(list[i].name)) { favs.add(p.name); store.set('poseFavs', JSON.stringify([...favs])); }
    if (!p.tags) p.tags = p.text; if (!p.text) p.text = p.tags;
    if (i >= 0) list[i] = p; else list.unshift(p);
    saveList(list, `Pose “${p.name}” saved`);
  });
  $('#poseCats').onclick = e => { const b = e.target.closest('[data-c]'); if (b) { cat = b.dataset.c; render(); } };
  $('#poseForm').onclick = e => { const b = e.target.closest('[data-f]'); if (b) { form = b.dataset.f; store.set('poseForm', form); render(); } };
  $('#poseSlotSeg').onclick = e => { const b = e.target.closest('[data-v]'); if (b) { slotChoice = b.dataset.v; render(); } };
  $('#poseSearch').oninput = render;
  $('#poseNew').onclick = () => { editing = -1; $('#poseList').scrollTop = 0; render(); };
  $('#poseReset').onclick = async () => { if (await ask('Put the built-in pose list back? Poses you added or changed are removed.', { danger: true, ok: 'Restore' })) saveList([], 'Built-in poses restored'); };
  $('#poseClear').onclick = () => { ticks.clear(); store.set('poseTicks', '[]'); render(); };
  $('#poseRandom').onclick = () => {
    const fm = curForm(), list = poses().filter(p => ticks.has(p.name));
    insert(poseSlot(list.map(p => fm === 'tags' ? p.tags : p.text)), `random pick of ${list.length} poses`);
  };

  // ---------- tabs ----------
  function setTab(t) {
    tab = t; $$('#poseTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === t));
    $$('#poseDlg [data-pane]').forEach(p => p.hidden = p.dataset.pane !== t);
    $('#poseSearch').parentElement.hidden = t !== 'lib';
    if (t === 'copy') drawHow(); if (t === 'draw') { drawHow(); skel.size(); }
  }
  $('#poseTabs').onclick = e => { const b = e.target.closest('[data-t]'); if (b) setTab(b.dataset.t); };
  function open(t = 'lib') { editing = null; $('#poseSearch').value = ''; render(); setTab(t); if (!dlg.open) dlg.showModal(); }
  $('#poseBtn').onclick = () => open();

  // ---------- copy a pose from a picture ----------
  // SDXL / SD: ControlNet OpenPose. Anima / Krea 2 / others: img2img from the picture, or make the pose with Illustrious
  // + OpenPose first and redraw that in the original model (Neo has no pose ControlNet for them).
  const DENOISE = { anima: 0.6, krea: 0.65 };
  const poseModule = () => ['dw_openpose_full', 'openpose_full', 'openpose'].find(m => cnAll.module.includes(m)) || 'None';
  function poseModel(fam) { // an installed OpenPose ControlNet for that family, by name
    const pose = cnAll.model.filter(m => /pose|union/i.test(m)), xlish = m => /xl|illustrious|noob|pony/i.test(m);
    return (fam === 'sd' ? pose.find(m => !xlish(m)) : pose.find(m => xlish(m) && /pose/i.test(m)) || pose.find(xlish)) || null;
  }
  const xlReady = () => forgeOpts.forge_checkpoint_xl && poseModel('xl');
  function drawHow() {
    const f = readForm(), fam = familyOf(f), name = archLabel(f.arch) || 'this model', cnFam = fam === 'xl' || fam === 'sd', model = cnFam && poseModel(fam);
    const missing = `<p class="note">No OpenPose ControlNet for ${fam === 'sd' ? 'SD 1.5' : 'SDXL'} is installed. Put one (for example <b>controlnet-openpose-sdxl-1.0</b>) in Forge's <code>models\\ControlNet</code> folder, then press Refresh in the Model section.</p>`;
    const two = `<button class="ghost" data-act="two" type="button"${xlReady() ? '' : ' disabled'}>Two steps: Illustrious + OpenPose, then redraw in ${esc(name)}</button>
      <p class="hint">Step 1 makes the pose with your SDXL / Illustrious / NoobAI model, which can follow a skeleton. Then press <b>Redraw in ${esc(name)}</b> under the picture: your own settings and prompt come back and redraw it through Image → Image. If the redraw loses the pose, lower Denoise to about 0.5.${xlReady() ? '' : ' Needs an SDXL / Illustrious / NoobAI model type with a checkpoint, and an OpenPose ControlNet for SDXL.'}</p>`;
    $('#poseHow').innerHTML = cnFam
      ? `<p class="hint">${esc(name)} can copy a pose closely with <b>ControlNet OpenPose</b>: it finds the skeleton in the picture and the new image follows it. Your prompt still decides who and what.</p>
        ${model ? `<button class="primary" data-act="cn" type="button">Use as pose reference</button><p class="hint">Sets ControlNet unit 1 to ${esc(poseModule())} + ${esc(model)} and shows the skeleton it found. The first time, Forge downloads the pose detector (a few hundred MB).</p>` : missing}`
      : `<p class="hint">${esc(name)} has no reliable pose ControlNet in Forge Neo, so it can't follow a skeleton. Two ways that work:</p>
        <button class="primary" data-act="i2i" type="button">Pose from this picture via Image → Image</button>
        <p class="hint">Starts from your picture and redraws it at denoise ${DENOISE[fam] || 0.65}. Keeps the pose and layout, but also some of its colors and shapes. Describe the pose in the prompt too.</p>${two}`;
    $('#skelHow').innerHTML = cnFam
      ? (model ? `<button class="primary" data-act="skel-cn" type="button">Use in ControlNet</button>` : missing)
      : `<p class="hint">${esc(name)} can't follow a skeleton directly.</p>${two.replace('data-act="two"', 'data-act="skel-two"')}`;
    for (const b of $$('#poseHow [data-act]')) b.disabled ||= !ref;
  }
  function setRef(url) {
    ref = url; const img = $('#poseRefImg');
    img.hidden = !url; if (url) img.src = url; $('#poseRefDrop').classList.toggle('has', !!url); $('#poseRefMap').hidden = true; drawHow();
  }
  let refs = 0; // only the newest picture counts
  const readFile = file => { if (!file?.type.startsWith('image/')) return toast('That is not an image', 'bad'); const my = ++refs, r = new FileReader(); r.onload = () => { if (my === refs) setRef(r.result); }; r.readAsDataURL(file); };
  $('#poseRefDrop').addEventListener('change', e => readFile(e.target.files[0]));
  $('#poseRefDrop').addEventListener('dragover', e => e.preventDefault());
  $('#poseRefDrop').addEventListener('drop', e => {
    e.preventDefault(); if (e.dataTransfer.files[0]) return readFile(e.dataTransfer.files[0]);
    const u = (e.dataTransfer.getData('text/uri-list') || '').split('\n')[0].trim();
    try { if (u && new URL(u, location.href).origin === location.origin) return fetch(u).then(r => r.blob()).then(readFile); } catch {}
  });
  // ControlNet unit 1: OpenPose type, the given preprocessor ('None' for a ready skeleton) and model, this image.
  async function toControlNet(url, module, fam) {
    const model = poseModel(fam); if (!model) { toast('No OpenPose ControlNet model is installed for this model type', 'bad'); return false; }
    writeForm({ cn: true, cn1On: true, cn1Type: cnTypes?.OpenPose ? 'OpenPose' : 'All' }); cnFilter(1);
    writeForm({ cn1Module: module, cn1Model: model, cn1Weight: 1, cn1Start: 0, cn1End: 1, cn1Resize: 'Crop and Resize' });
    cnSetImage(1, url);
    revealSec('controlnet'); // un-hides, opens, and leaves Simple view if needed (app.js)
    return true;
  }
  $('#poseDlg').addEventListener('click', async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const f = readForm(), fam = familyOf(f), act = b.dataset.act, url = act.startsWith('skel') ? skel.url() : ref;
    if (!url) return toast('Choose a picture first');
    if (act === 'cn' || act === 'skel-cn') {
      if (!await toControlNet(url, act === 'cn' ? poseModule() : 'None', fam)) return;
      if (act === 'skel-cn') { dlg.close(); return toast('Skeleton set in ControlNet unit 1. Press Generate.'); }
      b.disabled = true; toast('ControlNet set. Looking for the pose…');
      try { $('#poseRefMap').src = await cnPreview(1); $('#poseRefMap').hidden = false; toast('Pose found. Press Generate when ready.'); }
      catch (err) { toast('ControlNet is set, but the skeleton preview failed: ' + err.message, 'bad'); }
      b.disabled = false; return;
    }
    if (act === 'i2i') {
      dlg.close(); show('create'); setMode('img2img'); await window.Inpaint.setImage(url);
      const p = dropSlot(f.prompt);
      writeForm({ i2iDenoise: DENOISE[fam] || 0.65, i2iSizeMode: 'size', i2iResize: '1', prompt: p });
      return landed('#initCard', `Start image set at denoise ${DENOISE[fam] || 0.65}, at your Size section's size${p !== f.prompt ? '. Your random pose slot was taken out of the prompt' : ''}. Press Generate.`);
    }
    if (act === 'two' || act === 'skel-two') startTwoStep(url, act === 'two' ? poseModule() : 'None', f);
  });

  // ---------- two steps: make the pose with Illustrious + OpenPose, then redraw it in the original model ----------
  let job = null; // { back: the form to restore, mode, cnPrev, t, label, fam }
  function startTwoStep(url, module, f) {
    job = { back: f, mode, cnPrev: cnImg[1] || null, t: Date.now(), label: archLabel(f.arch) || 'your model', fam: familyOf(f) };
    // Step 1 is only about the pose: no hires, ADetailer or Couple, no LoRAs made for the other model, no pose slot.
    setMode('txt2img');
    writeForm({ ...typeDefaults('xl'), width: f.width, height: f.height, prompt: dropSlot(f.prompt).replace(/<lora:[^>]*>\s*,?\s*/g, ''), hr: false, ad: false, fc: false, dd: false });
    toControlNet(url, module, 'xl');
    selPreset = null; renderPresets(); dlg.close(); show('create'); drawJob();
    toast('Step 1 set up with SDXL / Illustrious / NoobAI. Press Generate.');
  }
  function drawJob() {
    $('#poseJob').hidden = !job;
    if (job) $('#poseJobText').innerHTML = `<b>Pose, step 1 of 2.</b> Press Generate: Illustrious follows the pose. When one looks right, press <b>Redraw in ${esc(job.label)}</b>.`;
    const en = shown, ok = job && en && Date.parse(en.time) >= job.t;
    $('#pvRedraw').hidden = !ok; if (ok) $('#pvRedraw').textContent = `Redraw in ${job.label}`;
  }
  $('#poseJobCancel').onclick = () => { const j = job; job = null; setMode(j.mode); writeForm(j.back); cnSetImage(1, j.cnPrev); drawJob(); toast('Back to your settings'); };
  $('#pvRedraw').onclick = async () => {
    const j = job, en = shown; if (!j || !en) return;
    job = null; writeForm(j.back); cnSetImage(1, j.cnPrev); setMode('img2img'); drawJob();
    await window.Inpaint.setImage(stillUrl(en));
    const p = dropSlot(j.back.prompt);
    writeForm({ i2iDenoise: DENOISE[j.fam] || 0.65, i2iSizeMode: 'scale', i2iScale: 1, prompt: p });
    $('#initCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    toast(`Your ${j.label} settings and prompt are back${p !== j.back.prompt ? ' (without the random pose slot)' : ''}, with the pose picture as start image. Press Generate.`);
  };

  // ---------- skeleton editor: 18 OpenPose points on black, drawn the way the OpenPose preprocessor draws them ----------
  const skel = (() => {
    const cv = $('#skel'), ctx = cv.getContext('2d');
    const START = [[.5, .15], [.5, .24], [.41, .25], [.37, .37], [.35, .48], [.59, .25], [.63, .37], [.65, .48], [.45, .51], [.44, .69], [.44, .87], [.55, .51], [.56, .69], [.56, .87], [.48, .135], [.52, .135], [.46, .145], [.54, .145]];
    const LIMBS = [[1, 2], [1, 5], [2, 3], [3, 4], [5, 6], [6, 7], [1, 8], [8, 9], [9, 10], [1, 11], [11, 12], [12, 13], [1, 0], [0, 14], [14, 16], [0, 15], [15, 17]];
    const COLORS = [[255, 0, 0], [255, 85, 0], [255, 170, 0], [255, 255, 0], [170, 255, 0], [85, 255, 0], [0, 255, 0], [0, 255, 85], [0, 255, 170], [0, 255, 255], [0, 170, 255], [0, 85, 255], [0, 0, 255], [85, 0, 255], [170, 0, 255], [255, 0, 255], [255, 0, 170], [255, 0, 85]];
    const MIRROR = [0, 1, 5, 6, 7, 2, 3, 4, 11, 12, 13, 8, 9, 10, 15, 14, 17, 16]; // left ↔ right
    let pts = read('skel', null); if (!Array.isArray(pts) || pts.length !== 18) pts = START.map(p => [...p]);
    let drag = -1;
    const rgb = (c, k = 1) => `rgb(${c.map(v => Math.round(v * k)).join(',')})`;
    function draw() {
      const W = cv.width, H = cv.height, s = Math.min(W, H) / 512, P = pts.map(([x, y]) => [x * W, y * H]);
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.lineCap = 'round';
      LIMBS.forEach(([a, b], i) => { ctx.strokeStyle = rgb(COLORS[i], 0.6); ctx.lineWidth = 8 * s; ctx.beginPath(); ctx.moveTo(...P[a]); ctx.lineTo(...P[b]); ctx.stroke(); });
      P.forEach((p, i) => { ctx.fillStyle = rgb(COLORS[i]); ctx.beginPath(); ctx.arc(p[0], p[1], 4 * s, 0, 7); ctx.fill(); });
    }
    function size() { const f = readForm(); cv.width = Math.max(64, f.width || 832); cv.height = Math.max(64, f.height || 1216); draw(); }
    const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, r]; };
    cv.addEventListener('pointerdown', e => {
      const [x, y, r] = at(e); let best = 28; drag = -1; // grab the nearest point within 28 screen pixels
      pts.forEach(([px, py], i) => { const d = Math.hypot((px - x) * r.width, (py - y) * r.height); if (d < best) { best = d; drag = i; } });
      if (drag >= 0) { cv.setPointerCapture(e.pointerId); e.preventDefault(); }
    });
    cv.addEventListener('pointermove', e => { if (drag < 0) return; const [x, y] = at(e); pts[drag] = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))]; draw(); });
    const up = () => { if (drag >= 0) store.set('skel', JSON.stringify(pts)); drag = -1; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    $('#skelReset').onclick = () => { pts = START.map(p => [...p]); store.set('skel', JSON.stringify(pts)); draw(); };
    $('#skelMirror').onclick = () => { pts = MIRROR.map(i => [1 - pts[i][0], pts[i][1]]); store.set('skel', JSON.stringify(pts)); draw(); };
    return { size, url: () => (size(), cv.toDataURL('image/png')) };
  })();

  // "Pose" under the preview / in an open image: that picture as the pose reference.
  // src: its address, or a picture still on its way (send.js; nothing when it could not be fetched, and send.js said so)
  window.Poses = { openCopy: async src => { open('copy'); setRef(null); const my = ++refs, pic = typeof src === 'string' ? await (await fetch(src)).blob() : await src; if (pic && my === refs) readFile(pic); }, drawPreview: drawJob, refresh: () => { editing = null; render(); } };
}
