import lodash from 'lodash';

// Parameter convert

export function convertABParameters(params: any): any {
  let res: Record<string, any> = {};
  lodash.forIn(params, (v: any) => {
    res = Object.assign(res, v);
  });
  if (res['m_RegMethod'] === 'BRAINS') {
    res['m_DTIRegOptions'] = res['m_DTIRegOptions_BRAINS'];
  } else {
    res['m_DTIRegOptions'] = res['m_DTIRegOptions_ANTS'];
  }
  return res;
}

// Qtree to hbuild

export function flattenQtree(qtree: any): any[] {
  const tree: any[] = [];
  if (qtree.children.length > 0) {
    tree.push(qtree);
    lodash.forEach(qtree.children, (v: any) => {
      tree.push(flattenQtree(v));
    });
  } else {
    tree.push(qtree)
    return tree.flat();
  }
  return tree.flat();
}

export function hbuildFromFlatTree(flattree: any[]): any {
  const hbuild: { build: Record<string, any>, project: { target_node: any } } = { build: {}, project: { target_node : flattree[0].label }};
  lodash.forEach(flattree, (v: any) => {
    if (v.files.length >= 0 || v.children.length >=0) {
      hbuild.build[v.label] = {
        label: v.label,
        id: v.id,
        components : v.children.map((x: any) => x.label),
        datasetfiles : v.files,
        filetype : 'list',
        type: v.files.length > 0 ? 'end_node' : 'node'
      }      
    }
  });
  return hbuild
}

export function hbuildFromQtree(qtree: any): any {
  return hbuildFromFlatTree(flattenQtree(qtree));
}

// Hbuild to Qtree

export function generateFromRoot(components: any, root_node_label = 'root', parent_id: any = null): any {
  const root = components[root_node_label];
  const tree = {
    id: root.id,
    label: root.label,
    parent_id,
    files: root.datasetfiles,
    children: [] as any[]
  }
  if (root.type === 'end_node') {
    return tree;
  } else {
    lodash.forEach(root.components, (v: any) => {
      tree.children.push(generateFromRoot(components, v, root.id))
    });
  }
  return tree;
}
export function qtreeFromHbuild(hbuild: any): any {
  return generateFromRoot(hbuild.build, hbuild.project.target_node);
}

// validation

export function isUniqueLabel(qtree: any, label: any): boolean {
  const flattened = flattenQtree(qtree);

  const result = !flattened.map((x: any) => x.label).includes(label);
  return result;
}

export function isUniqueId(qtree: any, id: any): boolean {
  const flattened = flattenQtree(qtree);
  const result = !flattened.map((x: any) => x.id).includes(id);
  return result;
}

export function isUniqueNode(qtree: any, node: any): boolean {
  // both checks always run (as with the former bitwise '&')
  const uniqueLabel = isUniqueLabel(qtree, node.label);
  const uniqueId = isUniqueId(qtree, node.id);
  return uniqueLabel && uniqueId;
}