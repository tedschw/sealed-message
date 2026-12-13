pragma circom 2.1.6;

include "../node_modules/circomlib/circuits/bitify.circom";
include "../node_modules/circomlib/circuits/comparators.circom";
include "../node_modules/circomlib/circuits/poseidon.circom";

// RFC 8439 arithmetic. Every addition's 33-bit decomposition constrains
// the carry; XOR inputs are explicitly constrained to 32 bits.
template Add32() {
    signal input a; signal input b; signal output out;
    component bits = Num2Bits(33);
    bits.in <== a+b;
    var low = 0;
    for (var i=0; i<32; i++) low += bits.out[i]*(2**i);
    out <== low;
}
template XorRotate32(rotation) {
    signal input a; signal input b; signal output out;
    component ab = Num2Bits(32); component bb = Num2Bits(32);
    ab.in <== a; bb.in <== b;
    signal xorBits[32];
    var value = 0;
    for (var i=0; i<32; i++) {
        xorBits[i] <== ab.out[i]+bb.out[i]-2*ab.out[i]*bb.out[i];
        value += xorBits[i]*(2**((i+rotation)%32));
    }
    out <== value;
}
template QuarterRound() {
    signal input in[4]; signal output out[4];
    component a1 = Add32(); a1.a <== in[0]; a1.b <== in[1];
    component d1 = XorRotate32(16); d1.a <== in[3]; d1.b <== a1.out;
    component c1 = Add32(); c1.a <== in[2]; c1.b <== d1.out;
    component b1 = XorRotate32(12); b1.a <== in[1]; b1.b <== c1.out;
    component a2 = Add32(); a2.a <== a1.out; a2.b <== b1.out;
    component d2 = XorRotate32(8); d2.a <== d1.out; d2.b <== a2.out;
    component c2 = Add32(); c2.a <== c1.out; c2.b <== d2.out;
    component b2 = XorRotate32(7); b2.a <== b1.out; b2.b <== c2.out;
    out[0] <== a2.out; out[1] <== b2.out;
    out[2] <== c2.out; out[3] <== d2.out;
}
template ChaChaBlock() {
    signal input key[8]; signal input nonce[3]; signal output words[16];
    signal state[21][16];
    state[0][0] <== 1634760805; state[0][1] <== 857760878;
    state[0][2] <== 2036477234; state[0][3] <== 1797285236;
    component kb[8]; component nb[3];
    for (var i=0; i<8; i++) {
        kb[i] = Num2Bits(32); kb[i].in <== key[i];
        state[0][i+4] <== key[i];
    }
    state[0][12] <== 1;
    for (var i=0; i<3; i++) {
        nb[i] = Num2Bits(32); nb[i].in <== nonce[i];
        state[0][i+13] <== nonce[i];
    }
    component qr[20][4];
    for (var round=0; round<20; round++) {
        for (var group=0; group<4; group++) {
            qr[round][group] = QuarterRound();
            for (var row=0; row<4; row++) {
                var col = group;
                if (round%2 == 1) col = (group+row)%4;
                qr[round][group].in[row] <== state[round][row*4+col];
            }
            for (var row=0; row<4; row++) {
                var col = group;
                if (round%2 == 1) col = (group+row)%4;
                state[round+1][row*4+col] <== qr[round][group].out[row];
            }
        }
    }
    component finish[16];
    for (var i=0; i<16; i++) {
        finish[i] = Add32(); finish[i].a <== state[20][i];
        finish[i].b <== state[0][i]; words[i] <== finish[i].out;
    }
}

template DictionaryPolicy(D) {
    signal input key[8];
    signal input message[64];
    signal input keyCommitment;
    signal input nonce[3];
    signal input ciphertext[64];
    signal input length;
    signal input dictionary[D];
    signal output match;

    component lengthBits = Num2Bits(7); lengthBits.in <== length;
    component lengthLimit = LessThan(7);
    lengthLimit.in[0] <== length; lengthLimit.in[1] <== 65;
    lengthLimit.out === 1;
    component nonempty = IsZero(); nonempty.in <== length; nonempty.out === 0;
    component commitment = Poseidon(8);
    for (var i=0; i<8; i++) commitment.inputs[i] <== key[i];
    commitment.out === keyCommitment;

    component cipher = ChaChaBlock();
    for (var i=0; i<8; i++) cipher.key[i] <== key[i];
    for (var i=0; i<3; i++) cipher.nonce[i] <== nonce[i];
    component streamBits[16];
    for (var i=0; i<16; i++) {
        streamBits[i] = Num2Bits(32); streamBits[i].in <== cipher.words[i];
    }

    component mb[64]; component cb[64]; component active[64];
    component lt32[64]; component lt127[64]; component eq9[64];
    component eq10[64]; component eq13[64];
    component lt48[64]; component lt58[64]; component lt65[64];
    component lt91[64]; component lt97[64]; component lt123[64];
    signal printable[64]; signal upper[64]; signal lower[64];
    signal digit[64]; signal isWord[65]; signal folded[64];
    signal value[65]; signal wordLength[65]; component wordLimit[64];
    signal ending[64]; component equal[D][64];
    signal noWordMatch[64][D+1]; signal atMatch[64]; signal noMatch[65];
    value[0] <== 0; wordLength[0] <== 0; isWord[64] <== 0; noMatch[0] <== 1;

    for (var i=0; i<64; i++) {
        mb[i] = Num2Bits(7); mb[i].in <== message[i];
        cb[i] = Num2Bits(8); cb[i].in <== ciphertext[i];
        for (var b=0; b<8; b++) {
            var plainBit = 0;
            if (b<7) plainBit = mb[i].out[b];
            cb[i].out[b] === plainBit+streamBits[i\4].out[(i%4)*8+b]
                -2*plainBit*streamBits[i\4].out[(i%4)*8+b];
        }
        active[i] = LessThan(7); active[i].in[0] <== i; active[i].in[1] <== length;
        message[i]*(1-active[i].out) === 0;
        lt32[i] = LessThan(8); lt32[i].in[0] <== message[i]; lt32[i].in[1] <== 32;
        lt127[i] = LessThan(8); lt127[i].in[0] <== message[i]; lt127[i].in[1] <== 127;
        eq9[i] = IsEqual(); eq9[i].in[0] <== message[i]; eq9[i].in[1] <== 9;
        eq10[i] = IsEqual(); eq10[i].in[0] <== message[i]; eq10[i].in[1] <== 10;
        eq13[i] = IsEqual(); eq13[i].in[0] <== message[i]; eq13[i].in[1] <== 13;
        printable[i] <== (1-lt32[i].out)*lt127[i].out;
        active[i].out*(1-printable[i]-eq9[i].out-eq10[i].out-eq13[i].out) === 0;
        lt48[i] = LessThan(8); lt48[i].in[0] <== message[i]; lt48[i].in[1] <== 48;
        lt58[i] = LessThan(8); lt58[i].in[0] <== message[i]; lt58[i].in[1] <== 58;
        lt65[i] = LessThan(8); lt65[i].in[0] <== message[i]; lt65[i].in[1] <== 65;
        lt91[i] = LessThan(8); lt91[i].in[0] <== message[i]; lt91[i].in[1] <== 91;
        lt97[i] = LessThan(8); lt97[i].in[0] <== message[i]; lt97[i].in[1] <== 97;
        lt123[i] = LessThan(8); lt123[i].in[0] <== message[i]; lt123[i].in[1] <== 123;
        digit[i] <== (1-lt48[i].out)*lt58[i].out;
        upper[i] <== (1-lt65[i].out)*lt91[i].out;
        lower[i] <== (1-lt97[i].out)*lt123[i].out;
        isWord[i] <== digit[i]+upper[i]+lower[i];
        folded[i] <== message[i]+32*upper[i];
        value[i+1] <== isWord[i]*(value[i]*128+folded[i]);
        wordLength[i+1] <== isWord[i]*(wordLength[i]+1);
        wordLimit[i] = LessThan(7);
        wordLimit[i].in[0] <== wordLength[i+1]; wordLimit[i].in[1] <== 17;
        wordLimit[i].out === 1;
    }
    for (var i=0; i<64; i++) {
        ending[i] <== isWord[i]*(1-isWord[i+1]);
        noWordMatch[i][0] <== 1;
        for (var k=0; k<D; k++) {
            equal[k][i] = IsEqual();
            equal[k][i].in[0] <== value[i+1]; equal[k][i].in[1] <== dictionary[k];
            noWordMatch[i][k+1] <== noWordMatch[i][k]*(1-equal[k][i].out);
        }
        atMatch[i] <== ending[i]*(1-noWordMatch[i][D]);
        noMatch[i+1] <== noMatch[i]*(1-atMatch[i]);
    }
    match <== 1-noMatch[64];
}

component main { public [keyCommitment, nonce, ciphertext, length, dictionary] } = DictionaryPolicy(256);
