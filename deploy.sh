#!/bin/bash

target_dir=/tools/devel/linux/DTI/DTIPlayground/dtiplayground/api/static/spa
npm run build
cd dist
# zip -r appends to an existing archive, so start fresh to avoid accumulating stale build files
rm -f $target_dir/spa.zip
zip -r $target_dir/spa.zip ./spa
cd ..


