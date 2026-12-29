"""Turns Google's YAMNet weights (yamnet.h5, Apache License 2.0) into an ONNX file for the browser.

    python tools/yamnet.py yamnet.h5 yamnet.onnx [--keep 0,13,14,...]

The batch norms are folded into the convolutions, so what is left is convolution, ReLU,
one average and one matrix. With --keep only those of the 521 classes are kept.
"""
import argparse
import h5py
import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

STRIDES = [1, 2, 1, 2, 1, 2, 1, 1, 1, 1, 1, 2, 1]
EPS = 1e-4


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('weights')
    ap.add_argument('out')
    ap.add_argument('--keep', default='')
    a = ap.parse_args()
    w = {}
    with h5py.File(a.weights, 'r') as f:
        f.visititems(lambda n, o: w.__setitem__(n.split('/', 1)[0] + '|' + '/'.join(n.split('/')[-3:]), o[()]) if hasattr(o, 'shape') else None)

    def get(layer, *ends):
        for k, v in w.items():
            if k.startswith(layer + '|') and all(e in k for e in ends):
                return v
        raise KeyError((layer, ends))

    nodes, init = [], []

    def const(name, arr):
        init.append(numpy_helper.from_array(arr.astype(np.float32), name))
        return name

    def conv(x, name, kernel, bn, stride, group=1):
        """kernel in ONNX order (out, in/group, h, w); bn = (beta, mean, variance)"""
        beta, mean, var = bn
        s = 1 / np.sqrt(var + EPS)
        nodes.append(helper.make_node('Conv', [x, const(name + '.w', kernel * s[:, None, None, None]), const(name + '.b', beta - mean * s)],
                                      [name + '.c'], auto_pad='SAME_UPPER', strides=[stride, stride], group=group))
        nodes.append(helper.make_node('Relu', [name + '.c'], [name]))
        return name

    def bn(layer, part=''):
        return tuple(get(layer, part + 'bn' if part else 'bn', e) for e in ('beta', 'moving_mean', 'moving_variance'))

    nodes.append(helper.make_node('Unsqueeze', ['patches', 'axis1'], ['x0']))
    init.append(numpy_helper.from_array(np.array([1], np.int64), 'axis1'))
    x = conv('x0', 'layer1', get('layer1', 'kernel').transpose(3, 2, 0, 1), bn('layer1'), 2)
    for i, s in enumerate(STRIDES, 2):
        L = f'layer{i}'
        d = get(L, 'depthwise_kernel')                      # h, w, channels, 1
        x = conv(x, L + 'd', d.transpose(2, 3, 0, 1), bn(L, 'depthwise_conv/'), s, group=d.shape[2])
        x = conv(x, L + 'p', get(L, 'pointwise_conv', 'kernel').transpose(3, 2, 0, 1), bn(L, 'pointwise_conv/'), 1)
    nodes.append(helper.make_node('GlobalAveragePool', [x], ['pool']))
    nodes.append(helper.make_node('Flatten', ['pool'], ['flat']))
    k, b = get('logits', 'kernel'), get('logits', 'bias')
    if a.keep:
        idx = [int(v) for v in a.keep.split(',')]
        k, b = k[:, idx], b[idx]
    nodes.append(helper.make_node('Gemm', ['flat', const('logits.w', k), const('logits.b', b)], ['logits']))
    nodes.append(helper.make_node('Sigmoid', ['logits'], ['scores']))
    g = helper.make_graph(nodes, 'yamnet', [helper.make_tensor_value_info('patches', TensorProto.FLOAT, ['n', 96, 64])],
                          [helper.make_tensor_value_info('scores', TensorProto.FLOAT, ['n', k.shape[1]])], init)
    m = helper.make_model(g, opset_imports=[helper.make_opsetid('', 17)], producer_name='never-mind')
    m.ir_version = 9
    onnx.checker.check_model(m)
    onnx.save(m, a.out)
    print(a.out, k.shape[1], 'classes')


main()
